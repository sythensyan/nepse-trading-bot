const Database = require('./database');
const winston = require('winston');
const moment = require('moment');

/**
 * Trade Manager for NEPSE Trader Pro
 * 
 * Manages active trades with trailing stops and automated exits
 * Implements the 14-day swing trading strategy
 */
class TradeManager {
    constructor() {
        this.db = new Database();
        
        // Configuration
        this.trailingStopPercent = parseFloat(process.env.TRAILING_STOP_PERCENT) || 3;
        this.stopLossPercent = parseFloat(process.env.STOP_LOSS_PERCENT) || 4;
        this.maxTradeDays = parseInt(process.env.MAX_TRADE_DAYS) || 14;
        
        this.logger = winston.createLogger({
            level: 'info',
            format: winston.format.combine(
                winston.format.timestamp(),
                winston.format.json()
            ),
            transports: [
                new winston.transports.File({ filename: 'logs/trade-manager.log' }),
                new winston.transports.Console()
            ]
        });
    }

    async monitorActiveTrades() {
        try {
            this.logger.info('Monitoring NEPSE active trades...');
            
            // Get all active trades
            const activeTrades = await this.db.getActiveTrades();
            
            if (activeTrades.length === 0) {
                this.logger.info('No NEPSE active trades to monitor');
                return { monitored: 0, exits: [], updates: [] };
            }

            const exitResults = [];
            const updateResults = [];

            for (const trade of activeTrades) {
                try {
                    const result = await this.evaluateTrade(trade);
                    
                    if (result.shouldExit) {
                        const exitResult = await this.executeExit(trade, result.exitReason, result.currentPrice);
                        exitResults.push(exitResult);
                    } else if (result.shouldUpdate) {
                        const updateResult = await this.updateTrade(trade, result);
                        updateResults.push(updateResult);
                    }
                } catch (error) {
                    this.logger.error(`Error evaluating NEPSE trade ${trade.id}: ${error.message}`);
                }
            }

            this.logger.info(`NEPSE trade monitoring completed: ${exitResults.length} exits, ${updateResults.length} updates`);
            
            return {
                monitored: activeTrades.length,
                exits: exitResults,
                updates: updateResults
            };
        } catch (error) {
            this.logger.error(`Error monitoring NEPSE active trades: ${error.message}`);
            return { monitored: 0, exits: [], updates: [], error: error.message };
        }
    }

    async evaluateTrade(trade) {
        try {
            // Get current price data
            const currentPriceData = await this.db.query(`
                SELECT * FROM stock_prices 
                WHERE symbol = ? 
                ORDER BY timestamp DESC 
                LIMIT 1
            `, [trade.symbol]);

            if (currentPriceData.length === 0) {
                this.logger.warn(`No current price data for ${trade.symbol}`);
                return { shouldExit: false, shouldUpdate: false, reason: 'No price data' };
            }

            const currentPrice = currentPriceData[0].price;
            const entryPrice = trade.entry_price;
            const currentHigh = trade.current_high;
            const stopLossPrice = trade.stop_loss_price;
            const trailingStopPrice = trade.trailing_stop_price;

            // Calculate trade age
            const entryDate = moment(trade.entry_date);
            const currentDate = moment();
            const daysHeld = currentDate.diff(entryDate, 'days');

            // Check exit conditions
            const exitConditions = {
                stopLoss: this.checkStopLoss(currentPrice, stopLossPrice),
                trailingStop: this.checkTrailingStop(currentPrice, trailingStopPrice),
                maxDays: this.checkMaxDays(daysHeld),
                forceExit: false
            };

            // Determine if should exit
            const shouldExit = exitConditions.stopLoss.triggered || 
                              exitConditions.trailingStop.triggered || 
                              exitConditions.maxDays.triggered;

            const exitReason = shouldExit ? this.determineExitReason(exitConditions) : null;

            // Check if trailing stop should be updated
            const shouldUpdate = !shouldExit && this.shouldUpdateTrailingStop(currentPrice, currentHigh);

            return {
                currentPrice,
                entryPrice,
                daysHeld,
                exitConditions,
                shouldExit,
                shouldUpdate,
                exitReason,
                newHigh: currentPrice > currentHigh ? currentPrice : null,
                newTrailingStop: shouldUpdate ? this.calculateNewTrailingStop(currentPrice) : null
            };
        } catch (error) {
            this.logger.error(`Error evaluating NEPSE trade ${trade.id}: ${error.message}`);
            return { shouldExit: false, shouldUpdate: false, error: error.message };
        }
    }

    checkStopLoss(currentPrice, stopLossPrice) {
        const triggered = currentPrice <= stopLossPrice;
        const percentage = ((stopLossPrice - currentPrice) / stopLossPrice) * 100;
        
        return {
            triggered,
            currentPrice,
            stopLossPrice,
            percentage: Math.abs(percentage).toFixed(2),
            reason: triggered ? `Stop loss triggered at ${percentage.toFixed(2)}% loss` : null
        };
    }

    checkTrailingStop(currentPrice, trailingStopPrice) {
        const triggered = currentPrice <= trailingStopPrice;
        const percentage = ((trailingStopPrice - currentPrice) / trailingStopPrice) * 100;
        
        return {
            triggered,
            currentPrice,
            trailingStopPrice,
            percentage: Math.abs(percentage).toFixed(2),
            reason: triggered ? `Trailing stop triggered at ${percentage.toFixed(2)}% below peak` : null
        };
    }

    checkMaxDays(daysHeld) {
        const triggered = daysHeld >= this.maxTradeDays;
        
        return {
            triggered,
            daysHeld,
            maxDays: this.maxTradeDays,
            reason: triggered ? `Maximum holding period reached (${daysHeld} days)` : null
        };
    }

    determineExitReason(exitConditions) {
        if (exitConditions.stopLoss.triggered) {
            return `STOP_LOSS: ${exitConditions.stopLoss.reason}`;
        }
        if (exitConditions.trailingStop.triggered) {
            return `TRAILING_STOP: ${exitConditions.trailingStop.reason}`;
        }
        if (exitConditions.maxDays.triggered) {
            return `MAX_DAYS: ${exitConditions.maxDays.reason}`;
        }
        return 'UNKNOWN';
    }

    shouldUpdateTrailingStop(currentPrice, currentHigh) {
        // Update if current price makes a new high
        return currentPrice > currentHigh;
    }

    calculateNewTrailingStop(newHigh) {
        // Calculate trailing stop at specified percentage below new high
        return newHigh * (1 - this.trailingStopPercent / 100);
    }

    async updateTrade(trade, evaluation) {
        try {
            const { newHigh, newTrailingStop } = evaluation;
            
            // Update trade with new high and trailing stop
            await this.db.updateTradeHighPrice(trade.id, newHigh, newTrailingStop);
            
            // Log the update
            await this.db.logEvent('TRADE_UPDATED', `Updated trailing stop for ${trade.symbol}`, JSON.stringify({
                tradeId: trade.id,
                symbol: trade.symbol,
                newHigh,
                newTrailingStop,
                previousHigh: trade.current_high,
                previousTrailingStop: trade.trailing_stop_price
            }));

            this.logger.info(`Updated ${trade.symbol}: New high ${newHigh}, New trailing stop ${newTrailingStop}`);

            return {
                success: true,
                tradeId: trade.id,
                symbol: trade.symbol,
                newHigh,
                newTrailingStop
            };
        } catch (error) {
            this.logger.error(`Error updating NEPSE trade ${trade.id}: ${error.message}`);
            return { success: false, error: error.message };
        }
    }

    async executeExit(trade, exitReason, currentPrice) {
        try {
            this.logger.info(`Executing exit for ${trade.symbol}: ${exitReason}`);

            // Calculate P&L
            const entryPrice = trade.entry_price;
            const quantity = trade.quantity;
            const pnl = (currentPrice - entryPrice) * quantity;
            const pnlPercentage = ((currentPrice - entryPrice) / entryPrice) * 100;

            // Close the active trade
            await this.db.closeTrade(trade.id, exitReason);

            // Move to trade history
            const tradeHistory = {
                symbol: trade.symbol,
                entry_price: entryPrice,
                exit_price: currentPrice,
                entry_date: trade.entry_date,
                exit_date: new Date().toISOString(),
                quantity: quantity,
                pnl: pnl,
                pnl_percentage: pnlPercentage,
                exit_reason: exitReason,
                confidence_score: trade.confidence_score,
                entry_logic: trade.entry_logic,
                holding_days: moment().diff(moment(trade.entry_date), 'days')
            };

            await this.db.insertTradeHistory(tradeHistory);

            // Log the exit
            await this.db.logEvent('TRADE_EXITED', `Exited ${trade.symbol}`, JSON.stringify({
                tradeId: trade.id,
                symbol: trade.symbol,
                entryPrice,
                exitPrice: currentPrice,
                pnl,
                pnlPercentage,
                exitReason,
                holdingDays: tradeHistory.holding_days
            }));

            this.logger.info(`Successfully exited ${trade.symbol}: P&L ${pnl.toFixed(2)} (${pnlPercentage.toFixed(2)}%)`);

            return {
                success: true,
                tradeId: trade.id,
                symbol: trade.symbol,
                entryPrice,
                exitPrice: currentPrice,
                pnl,
                pnlPercentage,
                exitReason,
                holdingDays: tradeHistory.holding_days
            };
        } catch (error) {
            this.logger.error(`Error executing NEPSE trade exit for ${trade.id}: ${error.message}`);
            return { success: false, error: error.message };
        }
    }

    async getTradePerformance(days = 30) {
        try {
            const performance = await this.db.query(`
                SELECT 
                    COUNT(*) as total_trades,
                    SUM(CASE WHEN pnl > 0 THEN 1 ELSE 0 END) as winning_trades,
                    SUM(CASE WHEN pnl < 0 THEN 1 ELSE 0 END) as losing_trades,
                    SUM(pnl) as total_pnl,
                    AVG(pnl_percentage) as avg_return,
                    MAX(pnl_percentage) as best_return,
                    MIN(pnl_percentage) as worst_return,
                    AVG(holding_days) as avg_holding_days,
                    COUNT(CASE WHEN exit_reason LIKE 'STOP_LOSS%' THEN 1 END) as stop_loss_exits,
                    COUNT(CASE WHEN exit_reason LIKE 'TRAILING_STOP%' THEN 1 END) as trailing_stop_exits,
                    COUNT(CASE WHEN exit_reason LIKE 'MAX_DAYS%' THEN 1 END) as max_days_exits
                FROM trade_history 
                WHERE exit_date >= datetime('now', '-${days} days')
            `);

            return performance[0] || {};
        } catch (error) {
            this.logger.error(`Error getting NEPSE trade performance: ${error.message}`);
            return {};
        }
    }

    async getCurrentPositionsValue() {
        try {
            const positions = await this.db.query(`
                SELECT 
                    at.*,
                    sp.price as current_price,
                    ((sp.price - at.entry_price) * at.quantity) as unrealized_pnl,
                    (((sp.price - at.entry_price) / at.entry_price) * 100) as unrealized_pnl_percentage
                FROM active_trades at
                LEFT JOIN stock_prices sp ON at.symbol = sp.symbol
                WHERE at.status = 'active'
                AND sp.timestamp = (
                    SELECT MAX(timestamp) 
                    FROM stock_prices sp2 
                    WHERE sp2.symbol = at.symbol
                )
            `);

            const totalValue = positions.reduce((sum, pos) => sum + (pos.current_price * pos.quantity), 0);
            const totalUnrealizedPnL = positions.reduce((sum, pos) => sum + pos.unrealized_pnl, 0);

            return {
                positions,
                totalPositions: positions.length,
                totalValue,
                totalUnrealizedPnL,
                avgUnrealizedPnLPercentage: positions.length > 0 
                    ? positions.reduce((sum, pos) => sum + pos.unrealized_pnl_percentage, 0) / positions.length 
                    : 0
            };
        } catch (error) {
            this.logger.error(`Error getting NEPSE current positions value: ${error.message}`);
            return { positions: [], totalPositions: 0, totalValue: 0, totalUnrealizedPnL: 0 };
        }
    }

    async getTradeDetails(tradeId) {
        try {
            const trade = await this.db.query(`
                SELECT * FROM active_trades WHERE id = ?
            `, [tradeId]);

            if (trade.length === 0) {
                return null;
            }

            const tradeData = trade[0];
            
            // Get current price
            const currentPriceData = await this.db.query(`
                SELECT price FROM stock_prices 
                WHERE symbol = ? 
                ORDER BY timestamp DESC 
                LIMIT 1
            `, [tradeData.symbol]);

            const currentPrice = currentPriceData.length > 0 ? currentPriceData[0].price : null;

            // Calculate current metrics
            const daysHeld = moment().diff(moment(tradeData.entry_date), 'days');
            const unrealizedPnL = currentPrice ? (currentPrice - tradeData.entry_price) * tradeData.quantity : 0;
            const unrealizedPnLPercentage = currentPrice ? ((currentPrice - tradeData.entry_price) / tradeData.entry_price) * 100 : 0;

            return {
                ...tradeData,
                currentPrice,
                daysHeld,
                unrealizedPnL,
                unrealizedPnLPercentage
            };
        } catch (error) {
            this.logger.error(`Error getting NEPSE trade details: ${error.message}`);
            return null;
        }
    }

    async runTradeManager() {
        try {
            this.logger.info('Running NEPSE trade manager...');
            
            const result = await this.monitorActiveTrades();
            
            if (result.exits.length > 0) {
                this.logger.info(`NEPSE trade manager executed ${result.exits.length} exits`);
            }
            
            if (result.updates.length > 0) {
                this.logger.info(`NEPSE trade manager updated ${result.updates.length} trailing stops`);
            }

            return {
                success: true,
                ...result
            };
        } catch (error) {
            this.logger.error(`Error running NEPSE trade manager: ${error.message}`);
            return { success: false, error: error.message };
        }
    }

    async getTradeManagerStats() {
        try {
            const [activePositions, recentPerformance] = await Promise.all([
                this.getCurrentPositionsValue(),
                this.getTradePerformance(30)
            ]);

            return {
                activePositions: activePositions.totalPositions,
                totalInvested: activePositions.totalValue,
                unrealizedPnL: activePositions.totalUnrealizedPnL,
                recentTrades: recentPerformance.total_trades || 0,
                winRate: recentPerformance.total_trades > 0 
                    ? ((recentPerformance.winning_trades / recentPerformance.total_trades) * 100).toFixed(2) + '%'
                    : '0%',
                avgReturn: recentPerformance.avg_return ? recentPerformance.avg_return.toFixed(2) + '%' : '0%',
                avgHoldingDays: recentPerformance.avg_holding_days || 0
            };
        } catch (error) {
            this.logger.error(`Error getting NEPSE trade manager stats: ${error.message}`);
            return {};
        }
    }
}

module.exports = TradeManager;
