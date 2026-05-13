const Database = require('./database');
const TechnicalAnalysis = require('./technical-analysis');
const SentimentAnalysis = require('./sentiment-analysis');
const winston = require('winston');
const moment = require('moment');

/**
 * Entry Algorithm for NEPSE Trader Pro
 * 
 * Generates buy signals based on technical and fundamental analysis
 * Implements the 14-day swing trading strategy
 */
class EntryAlgorithm {
    constructor() {
        this.db = new Database();
        this.technicalAnalysis = new TechnicalAnalysis();
        this.sentimentAnalysis = new SentimentAnalysis();
        
        // Configuration
        this.watchlistSize = parseInt(process.env.WATCHLIST_SIZE) || 15;
        this.volumeMultiplier = parseFloat(process.env.VOLUME_MULTIPLIER) || 1.5;
        this.maxPositions = parseInt(process.env.MAX_POSITIONS) || 5;
        this.minConfidenceScore = parseInt(process.env.MIN_CONFIDENCE_SCORE) || 60;
        
        this.logger = winston.createLogger({
            level: 'info',
            format: winston.format.combine(
                winston.format.timestamp(),
                winston.format.json()
            ),
            transports: [
                new winston.transports.File({ filename: 'logs/entry-algorithm.log' }),
                new winston.transports.Console()
            ]
        });
    }

    async updateWatchlist() {
        try {
            this.logger.info('Updating NEPSE watchlist with top volume stocks...');
            
            // Get top volume stocks from last trading session
            const topVolumeStocks = await this.db.query(`
                SELECT symbol, SUM(volume) as total_volume, AVG(price) as avg_price
                FROM stock_prices 
                WHERE timestamp >= datetime('now', 'start of day', '-1 day')
                GROUP BY symbol 
                HAVING total_volume > 0
                ORDER BY total_volume DESC 
                LIMIT ?
            `, [this.watchlistSize]);

            // Clear current watchlist and add new stocks
            await this.db.run('UPDATE watchlist SET is_active = 0');
            
            for (const stock of topVolumeStocks) {
                await this.db.addToWatchlist(stock.symbol);
                await this.db.updateWatchlistVolume(stock.symbol, stock.total_volume);
                
                this.logger.info(`Added ${stock.symbol} to NEPSE watchlist (Volume: ${stock.total_volume})`);
            }

            this.logger.info(`NEPSE watchlist updated with ${topVolumeStocks.length} stocks`);
            return topVolumeStocks;
        } catch (error) {
            this.logger.error(`Error updating NEPSE watchlist: ${error.message}`);
            return [];
        }
    }

    async checkEntryConditions(symbol) {
        try {
            this.logger.info(`Checking entry conditions for ${symbol}...`);

            // 1. Check if we already have an active position
            const existingTrade = await this.db.getActiveTradeBySymbol(symbol);
            if (existingTrade) {
                this.logger.info(`Skipping ${symbol} - already have active position`);
                return { symbol, reason: 'Already have active position', shouldBuy: false };
            }

            // 2. Get current stock data
            const currentPriceData = await this.db.query(`
                SELECT * FROM stock_prices 
                WHERE symbol = ? 
                ORDER BY timestamp DESC 
                LIMIT 1
            `, [symbol]);

            if (currentPriceData.length === 0) {
                this.logger.warn(`No price data available for ${symbol}`);
                return { symbol, reason: 'No price data available', shouldBuy: false };
            }

            const currentData = currentPriceData[0];
            const currentPrice = currentData.price;
            const currentVolume = currentData.volume;

            // 3. Get technical analysis
            const technicalData = await this.technicalAnalysis.analyzeSymbol(symbol);
            if (!technicalData || technicalData.error) {
                this.logger.warn(`Technical analysis failed for ${symbol}: ${technicalData?.error || 'Unknown error'}`);
                return { symbol, reason: 'Technical analysis failed', shouldBuy: false };
            }

            // 4. Get sentiment analysis
            const sentimentData = await this.sentimentAnalysis.getPositiveNoticesForSymbol(symbol, 48);
            const hasPositiveNotice = sentimentData.length > 0;
            const recentNotice = sentimentData[0] || null;

            // 5. Evaluate all entry conditions
            const conditions = {
                priceAboveEMA: this.evaluatePriceAboveEMA(currentPrice, technicalData.indicators.ema9),
                rsiOptimal: this.evaluateRSI(technicalData.indicators.rsi),
                volumeHigh: this.evaluateVolume(currentVolume, technicalData.indicators.volumeSMA),
                positiveNotice: this.evaluatePositiveNotice(hasPositiveNotice, recentNotice),
                overallScore: 0
            };

            // Calculate overall score
            conditions.overallScore = this.calculateOverallScore(conditions);

            // 6. Make final decision
            const shouldBuy = this.makeBuyDecision(conditions);

            const result = {
                symbol,
                currentPrice,
                currentVolume,
                technicalData,
                sentimentData,
                conditions,
                shouldBuy,
                confidenceScore: conditions.overallScore,
                entryLogic: this.generateEntryLogic(conditions, technicalData, recentNotice),
                timestamp: new Date().toISOString()
            };

            this.logger.info(`Entry analysis completed for ${symbol}: Buy=${shouldBuy}, Score=${conditions.overallScore}`);
            
            return result;
        } catch (error) {
            this.logger.error(`Error checking entry conditions for ${symbol}: ${error.message}`);
            return { symbol, reason: error.message, shouldBuy: false };
        }
    }

    evaluatePriceAboveEMA(currentPrice, ema9) {
        if (!ema9) return { passed: false, reason: 'EMA9 not available', score: 0 };
        
        const passed = currentPrice > ema9;
        const percentage = ((currentPrice - ema9) / ema9) * 100;
        
        return {
            passed,
            reason: passed ? `Price ${percentage.toFixed(2)}% above EMA9` : `Price ${Math.abs(percentage).toFixed(2)}% below EMA9`,
            score: passed ? 25 : 0,
            currentPrice,
            ema9,
            percentageAbove: percentage
        };
    }

    evaluateRSI(rsi) {
        if (!rsi) return { passed: false, reason: 'RSI not available', score: 0 };
        
        const minRSI = 45;
        const maxRSI = 65;
        const passed = rsi >= minRSI && rsi <= maxRSI;
        
        let score = 0;
        if (passed) {
            // Optimal range gets full score
            score = 25;
        } else if (rsi < minRSI) {
            // Oversold - partial score
            score = Math.max(0, 15 - (minRSI - rsi));
        } else {
            // Overbought - no score
            score = 0;
        }
        
        return {
            passed,
            reason: passed ? `RSI ${rsi.toFixed(2)} in optimal range` : `RSI ${rsi.toFixed(2)} outside optimal range (${minRSI}-${maxRSI})`,
            score,
            rsi,
            optimalRange: `${minRSI}-${maxRSI}`
        };
    }

    evaluateVolume(currentVolume, volumeSMA) {
        if (!volumeSMA) return { passed: false, reason: 'Volume SMA not available', score: 0 };
        
        const volumeRatio = currentVolume / volumeSMA;
        const passed = volumeRatio >= this.volumeMultiplier;
        
        let score = 0;
        if (passed) {
            // Higher volume ratio gets higher score
            score = Math.min(20, 10 + (volumeRatio - this.volumeMultiplier) * 5);
        }
        
        return {
            passed,
            reason: passed 
                ? `Volume ${volumeRatio.toFixed(2)}x average (threshold: ${this.volumeMultiplier}x)` 
                : `Volume ${volumeRatio.toFixed(2)}x average (below threshold: ${this.volumeMultiplier}x)`,
            score,
            currentVolume,
            volumeSMA,
            volumeRatio
        };
    }

    evaluatePositiveNotice(hasPositiveNotice, recentNotice) {
        if (!hasPositiveNotice) {
            return { passed: false, reason: 'No positive notice in last 48 hours', score: 0 };
        }

        let score = 0;
        let reason = '';
        
        if (recentNotice.priority === 'high') {
            score = 30;
            reason = `High priority notice: ${recentNotice.title.substring(0, 50)}...`;
        } else if (recentNotice.priority === 'medium') {
            score = 20;
            reason = `Medium priority notice: ${recentNotice.title.substring(0, 50)}...`;
        } else {
            score = 10;
            reason = `Positive notice: ${recentNotice.title.substring(0, 50)}...`;
        }

        return {
            passed: true,
            reason,
            score,
            notice: recentNotice,
            noticeAge: moment().diff(moment(recentNotice.published_date), 'hours')
        };
    }

    calculateOverallScore(conditions) {
        const totalScore = conditions.priceAboveEMA.score + 
                          conditions.rsiOptimal.score + 
                          conditions.volumeHigh.score + 
                          conditions.positiveNotice.score;
        
        return Math.round(totalScore);
    }

    makeBuyDecision(conditions) {
        // Must pass all critical conditions
        const criticalConditions = [
            conditions.priceAboveEMA.passed,
            conditions.rsiOptimal.passed,
            conditions.volumeHigh.passed,
            conditions.positiveNotice.passed
        ];

        const allCriticalPassed = criticalConditions.every(condition => condition);
        const minScoreMet = conditions.overallScore >= this.minConfidenceScore;

        return allCriticalPassed && minScoreMet;
    }

    generateEntryLogic(conditions, technicalData, recentNotice) {
        const logicParts = [];

        if (conditions.priceAboveEMA.passed) {
            logicParts.push(`Bullish EMA (${conditions.priceAboveEMA.percentageAbove.toFixed(2)}% above)`);
        }

        if (conditions.rsiOptimal.passed) {
            logicParts.push(`Optimal RSI (${technicalData.indicators.rsi.toFixed(2)})`);
        }

        if (conditions.volumeHigh.passed) {
            logicParts.push(`High Volume (${conditions.volumeHigh.volumeRatio.toFixed(2)}x avg)`);
        }

        if (conditions.positiveNotice.passed && recentNotice) {
            logicParts.push(`${recentNotice.priority.charAt(0).toUpperCase() + recentNotice.priority.slice(1)} Priority Notice`);
        }

        return logicParts.join(' + ') || 'No clear entry signals';
    }

    async scanForBuySignals() {
        try {
            this.logger.info('Scanning NEPSE for buy signals...');

            // Check if we have maximum positions
            const activeTrades = await this.db.getActiveTrades();
            if (activeTrades.length >= this.maxPositions) {
                this.logger.info(`Maximum positions reached (${this.maxPositions}), skipping scan`);
                return { signals: [], reason: 'Maximum positions reached' };
            }

            // Get watchlist
            const watchlist = await this.db.getWatchlist();
            if (watchlist.length === 0) {
                this.logger.warn('NEPSE watchlist is empty, updating...');
                await this.updateWatchlist();
                return { signals: [], reason: 'Watchlist was empty, updated now' };
            }

            // Check each symbol for entry conditions
            const symbols = watchlist.map(w => w.symbol);
            const entryAnalyses = [];

            for (const symbol of symbols) {
                try {
                    const analysis = await this.checkEntryConditions(symbol);
                    entryAnalyses.push(analysis);
                    
                    // Small delay to prevent overwhelming
                    await new Promise(resolve => setTimeout(resolve, 200));
                } catch (error) {
                    this.logger.error(`Error analyzing ${symbol}: ${error.message}`);
                }
            }

            // Filter for buy signals and sort by confidence score
            const buySignals = entryAnalyses
                .filter(analysis => analysis.shouldBuy)
                .sort((a, b) => b.confidenceScore - a.confidenceScore);

            this.logger.info(`Found ${buySignals.length} NEPSE buy signals`);
            
            return {
                signals: buySignals,
                totalAnalyzed: symbols.length,
                activePositions: activeTrades.length,
                maxPositions: this.maxPositions
            };
        } catch (error) {
            this.logger.error(`Error scanning NEPSE buy signals: ${error.message}`);
            return { signals: [], error: error.message };
        }
    }

    async executeBuySignal(buySignal) {
        try {
            this.logger.info(`Executing buy signal for ${buySignal.symbol}...`);

            // Calculate position size (simplified - use fixed amount or percentage)
            const positionSize = this.calculatePositionSize(buySignal);
            
            // Insert trade into database
            const tradeResult = await this.db.insertActiveTrade(
                buySignal.symbol,
                buySignal.currentPrice,
                positionSize,
                buySignal.confidenceScore,
                buySignal.entryLogic
            );

            // Log the trade execution
            await this.db.logEvent('BUY_EXECUTED', `Bought ${buySignal.symbol}`, JSON.stringify({
                symbol: buySignal.symbol,
                entryPrice: buySignal.currentPrice,
                quantity: positionSize,
                confidenceScore: buySignal.confidenceScore,
                entryLogic: buySignal.entryLogic,
                technicalData: buySignal.technicalData,
                sentimentData: buySignal.sentimentData
            }));

            this.logger.info(`Successfully executed buy for ${buySignal.symbol} at ${buySignal.currentPrice}`);

            return {
                success: true,
                tradeId: tradeResult.id,
                symbol: buySignal.symbol,
                entryPrice: buySignal.currentPrice,
                quantity: positionSize,
                confidenceScore: buySignal.confidenceScore
            };
        } catch (error) {
            this.logger.error(`Error executing buy signal for ${buySignal.symbol}: ${error.message}`);
            return { success: false, error: error.message };
        }
    }

    calculatePositionSize(buySignal) {
        // Simplified position sizing - could be enhanced with risk management
        const baseQuantity = 100; // Base quantity
        const confidenceMultiplier = buySignal.confidenceScore / 100;
        
        return Math.round(baseQuantity * confidenceMultiplier);
    }

    async runEntryAlgorithm() {
        try {
            this.logger.info('Running NEPSE entry algorithm...');
            
            // Update watchlist if needed
            const watchlist = await this.db.getWatchlist();
            if (watchlist.length === 0) {
                await this.updateWatchlist();
            }

            // Scan for buy signals
            const scanResult = await this.scanForBuySignals();
            
            if (scanResult.signals && scanResult.signals.length > 0) {
                this.logger.info(`Found ${scanResult.signals.length} potential NEPSE buy signals`);
                
                // Execute top signal (or multiple if we have capacity)
                const activeTrades = await this.db.getActiveTrades();
                const availableSlots = this.maxPositions - activeTrades.length;
                const signalsToExecute = scanResult.signals.slice(0, availableSlots);

                const executionResults = [];
                for (const signal of signalsToExecute) {
                    const result = await this.executeBuySignal(signal);
                    executionResults.push(result);
                }

                return {
                    success: true,
                    signalsFound: scanResult.signals.length,
                    signalsExecuted: executionResults.filter(r => r.success).length,
                    executionResults,
                    scanResult
                };
            }

            return {
                success: true,
                signalsFound: 0,
                reason: scanResult.reason || 'No NEPSE buy signals found'
            };
        } catch (error) {
            this.logger.error(`Error running NEPSE entry algorithm: ${error.message}`);
            return { success: false, error: error.message };
        }
    }

    async getEntryAlgorithmStats() {
        try {
            const stats = await this.db.query(`
                SELECT 
                    COUNT(*) as total_trades,
                    AVG(confidence_score) as avg_confidence,
                    COUNT(CASE WHEN entry_logic LIKE '%Bullish EMA%' THEN 1 END) as ema_signals,
                    COUNT(CASE WHEN entry_logic LIKE '%Optimal RSI%' THEN 1 END) as rsi_signals,
                    COUNT(CASE WHEN entry_logic LIKE '%High Volume%' THEN 1 END) as volume_signals,
                    COUNT(CASE WHEN entry_logic LIKE '%Priority Notice%' THEN 1 END) as notice_signals
                FROM active_trades 
                WHERE status = 'active'
            `);

            return stats[0] || {};
        } catch (error) {
            this.logger.error(`Error getting NEPSE entry algorithm stats: ${error.message}`);
            return {};
        }
    }
}

module.exports = EntryAlgorithm;
