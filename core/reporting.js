const Database = require('./database');
const TradeManager = require('./trade-manager');
const SentimentAnalysis = require('./sentiment-analysis');
const winston = require('winston');
const moment = require('moment');
const fs = require('fs');
const path = require('path');

/**
 * Reporting Engine for NEPSE Trader Pro
 * 
 * Generates daily, weekly, and monthly reports
 * Handles P&L tracking and performance analytics
 */
class Reporting {
    constructor() {
        this.db = new Database();
        this.tradeManager = new TradeManager();
        this.sentimentAnalysis = new SentimentAnalysis();
        
        this.logger = winston.createLogger({
            level: 'info',
            format: winston.format.combine(
                winston.format.timestamp(),
                winston.format.json()
            ),
            transports: [
                new winston.transports.File({ filename: 'logs/reporting.log' }),
                new winston.transports.Console()
            ]
        });

        // Ensure reports directory exists
        this.reportsDir = path.join(__dirname, '..', 'reports');
        if (!fs.existsSync(this.reportsDir)) {
            fs.mkdirSync(this.reportsDir, { recursive: true });
        }
    }

    async generateDailyReport() {
        try {
            this.logger.info('Generating NEPSE daily report...');
            
            const reportDate = moment().format('YYYY-MM-DD');
            
            // Gather all report data
            const [
                activePositions,
                recentPerformance,
                marketSentiment,
                todayActivity,
                weeklyPerformance
            ] = await Promise.all([
                this.tradeManager.getCurrentPositionsValue(),
                this.tradeManager.getTradePerformance(30),
                this.sentimentAnalysis.getMarketSentimentSummary(24),
                this.getTodayActivity(),
                this.tradeManager.getTradePerformance(7)
            ]);

            const report = {
                date: reportDate,
                timestamp: new Date().toISOString(),
                summary: {
                    activePositions: activePositions.totalPositions,
                    totalInvested: activePositions.totalValue,
                    unrealizedPnL: activePositions.totalUnrealizedPnL,
                    unrealizedPnLPercentage: activePositions.avgUnrealizedPnLPercentage
                },
                performance: {
                    recent30Days: recentPerformance,
                    recent7Days: weeklyPerformance
                },
                marketSentiment,
                positions: activePositions.positions,
                todayActivity,
                riskMetrics: this.calculateRiskMetrics(activePositions.positions, recentPerformance)
            };

            // Save report to file
            await this.saveReportToFile(report, `daily-${reportDate}`);
            
            // Log report generation
            await this.db.logEvent('DAILY_REPORT_GENERATED', 'NEPSE daily report generated', JSON.stringify({
                date: reportDate,
                activePositions: report.summary.activePositions,
                totalInvested: report.summary.totalInvested,
                unrealizedPnL: report.summary.unrealizedPnL
            }));

            this.logger.info(`NEPSE daily report generated for ${reportDate}`);
            return report;
        } catch (error) {
            this.logger.error(`Error generating NEPSE daily report: ${error.message}`);
            throw error;
        }
    }

    async getTodayActivity() {
        try {
            const today = moment().format('YYYY-MM-DD');
            
            // Get today's trades
            const todayTrades = await this.db.query(`
                SELECT * FROM trade_history 
                WHERE date(exit_date) = date(?)
                ORDER BY exit_date DESC
            `, [today]);

            // Get today's buy signals
            const todayBuys = await this.db.query(`
                SELECT * FROM active_trades 
                WHERE date(entry_date) = date(?)
                ORDER BY entry_date DESC
            `, [today]);

            // Get today's scraper activity
            const todayLogs = await this.db.getRecentLogs(24, 'SCRAPER_SUCCESS');

            return {
                tradesExited: todayTrades.length,
                newPositions: todayBuys.length,
                scraperCycles: todayLogs.length,
                trades: todayTrades,
                newBuys: todayBuys
            };
        } catch (error) {
            this.logger.error(`Error getting today's NEPSE activity: ${error.message}`);
            return {
                tradesExited: 0,
                newPositions: 0,
                scraperCycles: 0,
                trades: [],
                newBuys: []
            };
        }
    }

    calculateRiskMetrics(positions, performance) {
        try {
            if (!positions || positions.length === 0) {
                return {
                    portfolioRisk: 0,
                    maxDrawdown: 0,
                    sharpeRatio: 0,
                    winRate: 0,
                    avgRiskPerTrade: 0
                };
            }

            // Calculate portfolio risk (standard deviation of returns)
            const returns = positions.map(pos => pos.unrealized_pnl_percentage);
            const avgReturn = returns.reduce((sum, ret) => sum + ret, 0) / returns.length;
            const variance = returns.reduce((sum, ret) => sum + Math.pow(ret - avgReturn, 2), 0) / returns.length;
            const portfolioRisk = Math.sqrt(variance);

            // Calculate max drawdown from historical performance
            const maxDrawdown = performance.max_drawdown || 0;

            // Calculate Sharpe ratio (simplified)
            const avgAnnualReturn = (performance.avg_return || 0) * 252; // Annualized
            const riskFreeRate = 0.05; // 5% risk-free rate
            const sharpeRatio = portfolioRisk > 0 ? (avgAnnualReturn - riskFreeRate) / (portfolioRisk * Math.sqrt(252)) : 0;

            // Calculate win rate
            const winRate = performance.total_trades > 0 
                ? (performance.winning_trades / performance.total_trades) * 100 
                : 0;

            // Calculate average risk per trade
            const avgRiskPerTrade = Math.abs(portfolioRisk);

            return {
                portfolioRisk: Math.round(portfolioRisk * 100) / 100,
                maxDrawdown: Math.round(maxDrawdown * 100) / 100,
                sharpeRatio: Math.round(sharpeRatio * 100) / 100,
                winRate: Math.round(winRate * 100) / 100,
                avgRiskPerTrade: Math.round(avgRiskPerTrade * 100) / 100
            };
        } catch (error) {
            this.logger.error(`Error calculating NEPSE risk metrics: ${error.message}`);
            return {
                portfolioRisk: 0,
                maxDrawdown: 0,
                sharpeRatio: 0,
                winRate: 0,
                avgRiskPerTrade: 0
            };
        }
    }

    async generateWeeklyReport() {
        try {
            this.logger.info('Generating NEPSE weekly report...');
            
            const weekStart = moment().startOf('week').format('YYYY-MM-DD');
            const weekEnd = moment().endOf('week').format('YYYY-MM-DD');
            
            // Get weekly trade history
            const weeklyTrades = await this.db.query(`
                SELECT * FROM trade_history 
                WHERE exit_date >= ? AND exit_date <= ?
                ORDER BY exit_date DESC
            `, [weekStart, weekEnd]);

            // Calculate weekly metrics
            const weeklyPnL = weeklyTrades.reduce((sum, trade) => sum + trade.pnl, 0);
            const weeklyReturns = weeklyTrades.map(trade => trade.pnl_percentage);
            const avgWeeklyReturn = weeklyReturns.length > 0 
                ? weeklyReturns.reduce((sum, ret) => sum + ret, 0) / weeklyReturns.length 
                : 0;

            const report = {
                weekStart,
                weekEnd,
                totalTrades: weeklyTrades.length,
                weeklyPnL,
                avgWeeklyReturn,
                trades: weeklyTrades,
                bestTrade: weeklyTrades.length > 0 
                    ? weeklyTrades.reduce((best, trade) => trade.pnl > best.pnl ? trade : best)
                    : null,
                worstTrade: weeklyTrades.length > 0 
                    ? weeklyTrades.reduce((worst, trade) => trade.pnl < worst.pnl ? trade : worst)
                    : null
            };

            await this.saveReportToFile(report, `weekly-${weekStart}`);
            
            this.logger.info(`NEPSE weekly report generated for ${weekStart} to ${weekEnd}`);
            return report;
        } catch (error) {
            this.logger.error(`Error generating NEPSE weekly report: ${error.message}`);
            throw error;
        }
    }

    async generateMonthlyReport() {
        try {
            this.logger.info('Generating NEPSE monthly report...');
            
            const monthStart = moment().startOf('month').format('YYYY-MM-DD');
            const monthEnd = moment().endOf('month').format('YYYY-MM-DD');
            
            // Get monthly trade history
            const monthlyTrades = await this.db.query(`
                SELECT * FROM trade_history 
                WHERE exit_date >= ? AND exit_date <= ?
                ORDER BY exit_date DESC
            `, [monthStart, monthEnd]);

            // Get detailed monthly performance
            const monthlyPerformance = await this.tradeManager.getTradePerformance(30);

            // Calculate daily P&L for the month
            const dailyPnL = await this.calculateDailyPnL(monthStart, monthEnd);

            const report = {
                month: moment().format('YYYY-MM'),
                monthStart,
                monthEnd,
                performance: monthlyPerformance,
                dailyPnL,
                trades: monthlyTrades,
                topPerformers: this.getTopPerformers(monthlyTrades),
                worstPerformers: this.getWorstPerformers(monthlyTrades),
                exitReasons: this.analyzeExitReasons(monthlyTrades)
            };

            await this.saveReportToFile(report, `monthly-${moment().format('YYYY-MM')}`);
            
            this.logger.info(`NEPSE monthly report generated for ${moment().format('YYYY-MM')}`);
            return report;
        } catch (error) {
            this.logger.error(`Error generating NEPSE monthly report: ${error.message}`);
            throw error;
        }
    }

    async calculateDailyPnL(startDate, endDate) {
        try {
            const dailyPnL = await this.db.query(`
                SELECT 
                    date(exit_date) as trade_date,
                    SUM(pnl) as daily_pnl,
                    COUNT(*) as trade_count,
                    AVG(pnl_percentage) as avg_return
                FROM trade_history 
                WHERE exit_date >= ? AND exit_date <= ?
                GROUP BY date(exit_date)
                ORDER BY trade_date ASC
            `, [startDate, endDate]);

            return dailyPnL;
        } catch (error) {
            this.logger.error(`Error calculating NEPSE daily P&L: ${error.message}`);
            return [];
        }
    }

    getTopPerformers(trades, limit = 5) {
        if (!trades || trades.length === 0) return [];
        
        return trades
            .sort((a, b) => b.pnl_percentage - a.pnl_percentage)
            .slice(0, limit)
            .map(trade => ({
                symbol: trade.symbol,
                pnl: trade.pnl,
                pnlPercentage: trade.pnl_percentage,
                holdingDays: trade.holding_days,
                exitReason: trade.exit_reason
            }));
    }

    getWorstPerformers(trades, limit = 5) {
        if (!trades || trades.length === 0) return [];
        
        return trades
            .sort((a, b) => a.pnl_percentage - b.pnl_percentage)
            .slice(0, limit)
            .map(trade => ({
                symbol: trade.symbol,
                pnl: trade.pnl,
                pnlPercentage: trade.pnl_percentage,
                holdingDays: trade.holding_days,
                exitReason: trade.exit_reason
            }));
    }

    analyzeExitReasons(trades) {
        if (!trades || trades.length === 0) return {};
        
        const exitReasons = {};
        
        trades.forEach(trade => {
            const reason = trade.exit_reason;
            if (!exitReasons[reason]) {
                exitReasons[reason] = {
                    count: 0,
                    totalPnL: 0,
                    avgReturn: 0
                };
            }
            
            exitReasons[reason].count++;
            exitReasons[reason].totalPnL += trade.pnl;
        });

        // Calculate averages
        Object.keys(exitReasons).forEach(reason => {
            const reasonTrades = trades.filter(t => t.exit_reason === reason);
            exitReasons[reason].avgReturn = reasonTrades.reduce((sum, t) => sum + t.pnl_percentage, 0) / reasonTrades.length;
        });

        return exitReasons;
    }

    async saveReportToFile(report, filename) {
        try {
            const filePath = path.join(this.reportsDir, `${filename}.json`);
            fs.writeFileSync(filePath, JSON.stringify(report, null, 2));
            
            this.logger.info(`NEPSE report saved to ${filePath}`);
        } catch (error) {
            this.logger.error(`Error saving NEPSE report to file: ${error.message}`);
        }
    }

    async generateCSVReport(reportType = 'monthly', days = 30) {
        try {
            const trades = await this.db.query(`
                SELECT * FROM trade_history 
                WHERE exit_date >= datetime('now', '-${days} days')
                ORDER BY exit_date DESC
            `);

            if (trades.length === 0) {
                return null;
            }

            // Convert to CSV format
            const headers = [
                'Date', 'Symbol', 'Entry Price', 'Exit Price', 'Quantity', 
                'P&L', 'Return %', 'Holding Days', 'Exit Reason', 'Confidence Score'
            ];

            const csvRows = trades.map(trade => [
                moment(trade.exit_date).format('YYYY-MM-DD'),
                trade.symbol,
                trade.entry_price.toFixed(2),
                trade.exit_price.toFixed(2),
                trade.quantity,
                trade.pnl.toFixed(2),
                trade.pnl_percentage.toFixed(2),
                trade.holding_days,
                trade.exit_reason,
                trade.confidence_score || ''
            ]);

            const csvContent = [headers, ...csvRows]
                .map(row => row.map(cell => `"${cell}"`).join(','))
                .join('\n');

            const filename = `${reportType}-nepse-trades-${moment().format('YYYY-MM-DD')}.csv`;
            const filePath = path.join(this.reportsDir, filename);
            
            fs.writeFileSync(filePath, csvContent);
            
            this.logger.info(`NEPSE CSV report saved to ${filePath}`);
            return filePath;
        } catch (error) {
            this.logger.error(`Error generating NEPSE CSV report: ${error.message}`);
            return null;
        }
    }

    async getPerformanceSummary() {
        try {
            const [daily7, daily30, daily90] = await Promise.all([
                this.tradeManager.getTradePerformance(7),
                this.tradeManager.getTradePerformance(30),
                this.tradeManager.getTradePerformance(90)
            ]);

            const currentPositions = await this.tradeManager.getCurrentPositionsValue();

            return {
                current: {
                    activePositions: currentPositions.totalPositions,
                    totalInvested: currentPositions.totalValue,
                    unrealizedPnL: currentPositions.totalUnrealizedPnL
                },
                performance: {
                    last7Days: daily7,
                    last30Days: daily30,
                    last90Days: daily90
                }
            };
        } catch (error) {
            this.logger.error(`Error getting NEPSE performance summary: ${error.message}`);
            return null;
        }
    }

    async cleanupOldReports(daysToKeep = 30) {
        try {
            const cutoffDate = moment().subtract(daysToKeep, 'days');
            
            const files = fs.readdirSync(this.reportsDir);
            let deletedCount = 0;

            files.forEach(file => {
                const filePath = path.join(this.reportsDir, file);
                const stats = fs.statSync(filePath);
                
                if (moment(stats.mtime).isBefore(cutoffDate)) {
                    fs.unlinkSync(filePath);
                    deletedCount++;
                }
            });

            this.logger.info(`Cleaned up ${deletedCount} old NEPSE report files`);
            return deletedCount;
        } catch (error) {
            this.logger.error(`Error cleaning up old NEPSE reports: ${error.message}`);
            return 0;
        }
    }

    async exportAllData() {
        try {
            this.logger.info('Exporting all NEPSE trading data...');
            
            const exportData = {
                exportDate: new Date().toISOString(),
                activeTrades: await this.db.getActiveTrades(),
                tradeHistory: await this.db.getTradeHistory(365),
                stockPrices: await this.db.query(`
                    SELECT * FROM stock_prices 
                    WHERE timestamp >= datetime('now', '-90 days')
                    ORDER BY symbol, timestamp DESC
                `),
                officialNotices: await this.db.getRecentNotices(720), // 30 days
                technicalIndicators: await this.db.query(`
                    SELECT * FROM technical_indicators 
                    WHERE timestamp >= datetime('now', '-30 days')
                    ORDER BY symbol, timestamp DESC
                `)
            };

            const filename = `nepse-full-export-${moment().format('YYYY-MM-DD-HH-mm-ss')}.json`;
            const filePath = path.join(this.reportsDir, filename);
            
            fs.writeFileSync(filePath, JSON.stringify(exportData, null, 2));
            
            this.logger.info(`NEPSE full data export saved to ${filePath}`);
            return filePath;
        } catch (error) {
            this.logger.error(`Error exporting NEPSE data: ${error.message}`);
            return null;
        }
    }
}

module.exports = Reporting;
