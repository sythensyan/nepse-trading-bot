const Database = require('./database');
const winston = require('winston');
const moment = require('moment');

/**
 * Technical Analysis Engine for NEPSE Trader Pro
 * 
 * Calculates technical indicators for trading decisions
 * Uses technicalindicators library for calculations
 */
class TechnicalAnalysis {
    constructor() {
        this.db = new Database();
        this.rsiPeriod = parseInt(process.env.RSI_PERIOD) || 14;
        this.emaPeriod = parseInt(process.env.EMA_PERIOD) || 9;
        this.volumePeriod = parseInt(process.env.VOLUME_PERIOD) || 10;
        
        this.logger = winston.createLogger({
            level: 'info',
            format: winston.format.combine(
                winston.format.timestamp(),
                winston.format.json()
            ),
            transports: [
                new winston.transports.File({ filename: 'logs/technical-analysis.log' }),
                new winston.transports.Console()
            ]
        });
    }

    // Simple RSI calculation
    calculateRSI(prices, period = this.rsiPeriod) {
        if (prices.length < period + 1) {
            return null;
        }

        let gains = 0;
        let losses = 0;
        
        // Calculate initial average gains and losses
        for (let i = 1; i <= period; i++) {
            const difference = prices[i] - prices[i - 1];
            if (difference >= 0) {
                gains += difference;
            } else {
                losses += Math.abs(difference);
            }
        }
        
        let avgGain = gains / period;
        let avgLoss = losses / period;
        
        // Calculate RSI using smoothed moving average
        for (let i = period + 1; i < prices.length; i++) {
            const difference = prices[i] - prices[i - 1];
            avgGain = (avgGain * (period - 1) + (difference >= 0 ? difference : 0)) / period;
            avgLoss = (avgLoss * (period - 1) + (difference < 0 ? Math.abs(difference) : 0)) / period;
        }
        
        if (avgLoss === 0) {
            return 100;
        }
        
        const rs = avgGain / avgLoss;
        const rsi = 100 - (100 / (1 + rs));
        
        return rsi;
    }

    // Simple EMA calculation
    calculateEMA(prices, period = this.emaPeriod) {
        if (prices.length < period) {
            return null;
        }

        const multiplier = 2 / (period + 1);
        let ema = prices[0];
        
        for (let i = 1; i < prices.length; i++) {
            ema = (prices[i] * multiplier) + (ema * (1 - multiplier));
        }
        
        return ema;
    }

    // Simple SMA calculation
    calculateSMA(prices, period) {
        if (prices.length < period) {
            return null;
        }

        const sum = prices.slice(-period).reduce((acc, price) => acc + price, 0);
        return sum / period;
    }

    // Calculate Volume SMA
    calculateVolumeSMA(volumes, period = this.volumePeriod) {
        if (volumes.length < period) {
            return null;
        }

        const sum = volumes.slice(-period).reduce((acc, volume) => acc + volume, 0);
        return sum / period;
    }

    // Calculate MACD
    calculateMACD(prices, fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
        if (prices.length < slowPeriod) {
            return null;
        }

        const emaFast = this.calculateEMA(prices, fastPeriod);
        const emaSlow = this.calculateEMA(prices, slowPeriod);
        
        if (!emaFast || !emaSlow) {
            return null;
        }

        const macdLine = emaFast - emaSlow;
        
        // For simplicity, we'll use a basic signal calculation
        const signal = macdLine * 0.9; // Simplified signal line
        const histogram = macdLine - signal;
        
        return {
            macd: macdLine,
            signal: signal,
            histogram: histogram
        };
    }

    // Calculate Bollinger Bands
    calculateBollingerBands(prices, period = 20, stdDev = 2) {
        if (prices.length < period) {
            return null;
        }

        const sma = this.calculateSMA(prices, period);
        const recentPrices = prices.slice(-period);
        
        // Calculate standard deviation
        const mean = sma;
        const squaredDiffs = recentPrices.map(price => Math.pow(price - mean, 2));
        const avgSquaredDiff = squaredDiffs.reduce((acc, diff) => acc + diff, 0) / period;
        const standardDeviation = Math.sqrt(avgSquaredDiff);
        
        return {
            upper: sma + (standardDeviation * stdDev),
            middle: sma,
            lower: sma - (standardDeviation * stdDev)
        };
    }

    // Calculate Stochastic
    calculateStochastic(highs, lows, closes, kPeriod = 14, dPeriod = 3) {
        if (highs.length < kPeriod) {
            return null;
        }

        const recentHighs = highs.slice(-kPeriod);
        const recentLows = lows.slice(-kPeriod);
        const recentCloses = closes.slice(-kPeriod);
        
        const highestHigh = Math.max(...recentHighs);
        const lowestLow = Math.min(...recentLows);
        
        const currentClose = recentCloses[recentCloses.length - 1];
        
        let kPercent = ((currentClose - lowestLow) / (highestHigh - lowestLow)) * 100;
        if (isNaN(kPercent)) kPercent = 50; // Default if no price change
        
        // Simplified D calculation
        const dPercent = kPercent * 0.9; // Simplified smoothing
        
        return {
            k: kPercent,
            d: dPercent
        };
    }

    async getSymbolTechnicalData(symbol, days = 30) {
        try {
            // Get price history for the symbol
            const priceHistory = await this.db.getPriceHistory(symbol, days);
            
            if (priceHistory.length < this.rsiPeriod + 1) {
                this.logger.warn(`Insufficient data for ${symbol}: ${priceHistory.length} records`);
                return null;
            }

            // Extract arrays for calculations
            const prices = priceHistory.map(p => p.close).reverse(); // Reverse for chronological order
            const volumes = priceHistory.map(p => p.volume).reverse();
            const highs = priceHistory.map(p => p.high).reverse();
            const lows = priceHistory.map(p => p.low).reverse();

            // Calculate all indicators
            const [
                rsi,
                ema9,
                ema20,
                sma20,
                volumeSMA,
                macd,
                bollingerBands,
                stochastic
            ] = [
                this.calculateRSI(prices),
                this.calculateEMA(prices, 9),
                this.calculateEMA(prices, 20),
                this.calculateSMA(prices, 20),
                this.calculateVolumeSMA(volumes),
                this.calculateMACD(prices),
                this.calculateBollingerBands(prices),
                this.calculateStochastic(highs, lows, prices)
            ];

            const currentPrice = prices[prices.length - 1];
            const currentVolume = volumes[volumes.length - 1];
            const volumeRatio = volumeSMA ? currentVolume / volumeSMA : null;

            const technicalData = {
                symbol,
                currentPrice,
                currentVolume,
                timestamp: new Date().toISOString(),
                indicators: {
                    rsi: rsi ? parseFloat(rsi.toFixed(2)) : null,
                    ema9: ema9 ? parseFloat(ema9.toFixed(2)) : null,
                    ema20: ema20 ? parseFloat(ema20.toFixed(2)) : null,
                    sma20: sma20 ? parseFloat(sma20.toFixed(2)) : null,
                    volumeSMA: volumeSMA ? parseInt(volumeSMA) : null,
                    volumeRatio: volumeRatio ? parseFloat(volumeRatio.toFixed(2)) : null,
                    macd: macd ? {
                        macd: parseFloat(macd.macd.toFixed(4)),
                        signal: parseFloat(macd.signal.toFixed(4)),
                        histogram: parseFloat(macd.histogram.toFixed(4))
                    } : null,
                    bollingerBands: bollingerBands ? {
                        upper: parseFloat(bollingerBands.upper.toFixed(2)),
                        middle: parseFloat(bollingerBands.middle.toFixed(2)),
                        lower: parseFloat(bollingerBands.lower.toFixed(2))
                    } : null,
                    stochastic: stochastic ? {
                        k: parseFloat(stochastic.k.toFixed(2)),
                        d: parseFloat(stochastic.d.toFixed(2))
                    } : null
                }
            };

            // Cache the indicators in database
            await this.cacheIndicators(technicalData);

            return technicalData;
        } catch (error) {
            this.logger.error(`Error getting technical data for ${symbol}: ${error.message}`);
            return null;
        }
    }

    async cacheIndicators(technicalData) {
        try {
            const { symbol, indicators } = technicalData;
            const timestamp = new Date().toISOString();

            // Cache each indicator
            const indicatorsToCache = [
                { type: 'RSI', period: this.rsiPeriod, value: indicators.rsi },
                { type: 'EMA', period: 9, value: indicators.ema9 },
                { type: 'EMA', period: 20, value: indicators.ema20 },
                { type: 'SMA', period: 20, value: indicators.sma20 },
                { type: 'VOLUME_SMA', period: this.volumePeriod, value: indicators.volumeSMA }
            ];

            for (const indicator of indicatorsToCache) {
                if (indicator.value !== null) {
                    await this.db.insertTechnicalIndicator(
                        symbol,
                        indicator.type,
                        indicator.period,
                        indicator.value
                    );
                }
            }

            // Cache complex indicators as JSON
            if (indicators.macd) {
                await this.db.insertTechnicalIndicator(
                    symbol,
                    'MACD',
                    0,
                    JSON.stringify(indicators.macd)
                );
            }

            if (indicators.bollingerBands) {
                await this.db.insertTechnicalIndicator(
                    symbol,
                    'BBANDS',
                    0,
                    JSON.stringify(indicators.bollingerBands)
                );
            }

            if (indicators.stochastic) {
                await this.db.insertTechnicalIndicator(
                    symbol,
                    'STOCH',
                    0,
                    JSON.stringify(indicators.stochastic)
                );
            }
        } catch (error) {
            this.logger.error(`Error caching indicators: ${error.message}`);
        }
    }

    // Signal generation methods
    isPriceAboveEMA(currentPrice, ema) {
        return currentPrice > ema;
    }

    isRSIBullish(rsi, min = 45, max = 65) {
        return rsi >= min && rsi <= max;
    }

    isVolumeHigh(currentVolume, avgVolume, multiplier = 1.5) {
        return currentVolume > (avgVolume * multiplier);
    }

    isMACDBullish(macdData) {
        if (!macdData) return false;
        return macdData.macd > macdData.signal && macdData.histogram > 0;
    }

    isStochasticOversold(stochasticData, threshold = 20) {
        if (!stochasticData) return false;
        return stochasticData.k < threshold && stochasticData.d < threshold;
    }

    isStochasticOverbought(stochasticData, threshold = 80) {
        if (!stochasticData) return false;
        return stochasticData.k > threshold && stochasticData.d > threshold;
    }

    isNearBollingerLower(currentPrice, bollingerBands, threshold = 0.02) {
        if (!bollingerBands) return false;
        const distance = Math.abs(currentPrice - bollingerBands.lower) / bollingerBands.lower;
        return distance <= threshold;
    }

    // Comprehensive signal analysis
    async analyzeSymbol(symbol) {
        try {
            const technicalData = await this.getSymbolTechnicalData(symbol);
            if (!technicalData || technicalData.error) {
                return { symbol, error: 'Insufficient data' };
            }

            const { currentPrice, currentVolume, indicators } = technicalData;
            const signals = {
                symbol,
                currentPrice,
                currentVolume,
                signals: {},
                score: 0,
                maxScore: 0
            };

            // EMA Signal
            if (indicators.ema9) {
                signals.signals.emaBullish = this.isPriceAboveEMA(currentPrice, indicators.ema9);
                signals.maxScore += 20;
                if (signals.signals.emaBullish) signals.score += 20;
            }

            // RSI Signal
            if (indicators.rsi) {
                signals.signals.rsiOptimal = this.isRSIBullish(indicators.rsi);
                signals.maxScore += 25;
                if (signals.signals.rsiOptimal) signals.score += 25;
            }

            // Volume Signal
            if (indicators.volumeSMA && indicators.volumeRatio) {
                signals.signals.volumeHigh = this.isVolumeHigh(currentVolume, indicators.volumeSMA);
                signals.maxScore += 20;
                if (signals.signals.volumeHigh) signals.score += 20;
            }

            // MACD Signal
            if (indicators.macd) {
                signals.signals.macdBullish = this.isMACDBullish(indicators.macd);
                signals.maxScore += 15;
                if (signals.signals.macdBullish) signals.score += 15;
            }

            // Stochastic Signal
            if (indicators.stochastic) {
                signals.signals.stochasticOversold = this.isStochasticOversold(indicators.stochastic);
                signals.maxScore += 10;
                if (signals.signals.stochasticOversold) signals.score += 10;
            }

            // Bollinger Bands Signal
            if (indicators.bollingerBands) {
                signals.signals.nearLowerBand = this.isNearBollingerLower(currentPrice, indicators.bollingerBands);
                signals.maxScore += 10;
                if (signals.signals.nearLowerBand) signals.score += 10;
            }

            // Calculate overall confidence score
            signals.confidenceScore = signals.maxScore > 0 ? Math.round((signals.score / signals.maxScore) * 100) : 0;
            signals.indicators = indicators;

            return signals;
        } catch (error) {
            this.logger.error(`Error analyzing ${symbol}: ${error.message}`);
            return { symbol, error: error.message };
        }
    }

    async analyzeMultipleSymbols(symbols) {
        const analyses = [];
        
        for (const symbol of symbols) {
            try {
                const analysis = await this.analyzeSymbol(symbol);
                analyses.push(analysis);
                
                // Small delay to prevent overwhelming the system
                await new Promise(resolve => setTimeout(resolve, 100));
            } catch (error) {
                this.logger.error(`Error in batch analysis for ${symbol}: ${error.message}`);
                analyses.push({ symbol, error: error.message });
            }
        }

        return analyses;
    }

    async getTopTechnicalSignals(limit = 10) {
        try {
            // Get watchlist symbols
            const watchlist = await this.db.getWatchlist();
            const symbols = watchlist.map(w => w.symbol).slice(0, limit);

            if (symbols.length === 0) {
                return [];
            }

            const analyses = await this.analyzeMultipleSymbols(symbols);
            
            // Filter out errors and sort by confidence score
            const validAnalyses = analyses
                .filter(a => !a.error && a.confidenceScore > 0)
                .sort((a, b) => b.confidenceScore - a.confidenceScore);

            return validAnalyses;
        } catch (error) {
            this.logger.error(`Error getting top technical signals: ${error.message}`);
            return [];
        }
    }
}

module.exports = TechnicalAnalysis;
