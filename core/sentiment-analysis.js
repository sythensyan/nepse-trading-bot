const Database = require('./database');
const winston = require('winston');

/**
 * Sentiment Analysis Engine for NEPSE Trader Pro
 * 
 * Analyzes official notices for sentiment and priority
 * Uses keyword-based scoring for NEPSE corporate actions
 */
class SentimentAnalysis {
    constructor() {
        this.db = new Database();
        this.minSentimentScore = parseFloat(process.env.MIN_SENTIMENT_SCORE) || 0.6;
        
        this.logger = winston.createLogger({
            level: 'info',
            format: winston.format.combine(
                winston.format.timestamp(),
                winston.format.json()
            ),
            transports: [
                new winston.transports.File({ filename: 'logs/sentiment-analysis.log' }),
                new winston.transports.Console()
            ]
        });

        // Sentiment keywords and weights
        this.positiveKeywords = {
            'dividend': { weight: 0.8, category: 'financial' },
            'bonus': { weight: 0.7, category: 'financial' },
            'right': { weight: 0.6, category: 'financial' },
            'split': { weight: 0.5, category: 'financial' },
            'merger': { weight: 0.7, category: 'corporate' },
            'acquisition': { weight: 0.7, category: 'corporate' },
            'profit': { weight: 0.6, category: 'financial' },
            'growth': { weight: 0.4, category: 'performance' },
            'expansion': { weight: 0.5, category: 'corporate' },
            'contract': { weight: 0.6, category: 'business' },
            'agreement': { weight: 0.5, category: 'business' },
            'partnership': { weight: 0.5, category: 'business' },
            'quarterly': { weight: 0.4, category: 'reporting' },
            'annual': { weight: 0.4, category: 'reporting' },
            'report': { weight: 0.3, category: 'reporting' },
            'result': { weight: 0.3, category: 'reporting' },
            'announcement': { weight: 0.2, category: 'general' },
            'approved': { weight: 0.4, category: 'regulatory' },
            'licensed': { weight: 0.5, category: 'regulatory' },
            'certified': { weight: 0.4, category: 'regulatory' },
            'award': { weight: 0.6, category: 'achievement' },
            'recognition': { weight: 0.5, category: 'achievement' },
            'increase': { weight: 0.4, category: 'performance' },
            'improved': { weight: 0.4, category: 'performance' },
            'success': { weight: 0.5, category: 'performance' },
            'achievement': { weight: 0.5, category: 'achievement' },
            'completed': { weight: 0.3, category: 'general' },
            'launched': { weight: 0.4, category: 'business' },
            'introduced': { weight: 0.3, category: 'business' }
        };

        this.negativeKeywords = {
            'loss': { weight: -0.8, category: 'financial' },
            'default': { weight: -0.9, category: 'financial' },
            'suspension': { weight: -0.7, category: 'regulatory' },
            'delisting': { weight: -0.9, category: 'regulatory' },
            'bankruptcy': { weight: -0.9, category: 'financial' },
            'fraud': { weight: -0.8, category: 'legal' },
            'investigation': { weight: -0.6, category: 'legal' },
            'penalty': { weight: -0.5, category: 'legal' },
            'fine': { weight: -0.5, category: 'legal' },
            'warning': { weight: -0.4, category: 'regulatory' },
            'decline': { weight: -0.4, category: 'performance' },
            'decrease': { weight: -0.4, category: 'performance' },
            'delayed': { weight: -0.3, category: 'operational' },
            'postponed': { weight: -0.3, category: 'operational' },
            'cancelled': { weight: -0.5, category: 'operational' },
            'rejected': { weight: -0.4, category: 'regulatory' },
            'denied': { weight: -0.4, category: 'regulatory' },
            'violation': { weight: -0.6, category: 'legal' },
            'breach': { weight: -0.5, category: 'legal' },
            'lawsuit': { weight: -0.6, category: 'legal' },
            'litigation': { weight: -0.6, category: 'legal' },
            'controversy': { weight: -0.5, category: 'legal' },
            'scandal': { weight: -0.7, category: 'legal' },
            'misconduct': { weight: -0.6, category: 'legal' },
            'terminated': { weight: -0.5, category: 'operational' },
            'ceased': { weight: -0.6, category: 'operational' },
            'closed': { weight: -0.4, category: 'operational' },
            'shutdown': { weight: -0.7, category: 'operational' }
        };

        // High priority patterns
        this.highPriorityPatterns = [
            { pattern: /\b(dividend|bonus|right|split)\b/i, weight: 0.3, reason: 'Corporate Action' },
            { pattern: /\b(quarterly|annual)\s+report\b/i, weight: 0.2, reason: 'Financial Report' },
            { pattern: /\b(AGM|EGM)\b/i, weight: 0.2, reason: 'Shareholder Meeting' },
            { pattern: /\b(merger|acquisition|takeover)\b/i, weight: 0.3, reason: 'M&A Activity' },
            { pattern: /\b(ipo|fpo|right\s+share)\b/i, weight: 0.3, reason: 'Capital Raising' }
        ];
    }

    analyzeNotice(title, content = '') {
        try {
            const fullText = `${title} ${content}`.toLowerCase();
            
            let sentimentScore = 0.5; // Neutral base score
            const matchedKeywords = [];
            const categories = new Set();
            let priorityBoost = 0;

            // Analyze positive keywords
            for (const [keyword, data] of Object.entries(this.positiveKeywords)) {
                if (fullText.includes(keyword)) {
                    sentimentScore += data.weight;
                    matchedKeywords.push({ keyword, weight: data.weight, category: data.category, type: 'positive' });
                    categories.add(data.category);
                }
            }

            // Analyze negative keywords
            for (const [keyword, data] of Object.entries(this.negativeKeywords)) {
                if (fullText.includes(keyword)) {
                    sentimentScore += data.weight; // Note: weights are negative
                    matchedKeywords.push({ keyword, weight: data.weight, category: data.category, type: 'negative' });
                    categories.add(data.category);
                }
            }

            // Check for high priority patterns
            const matchedPatterns = [];
            for (const patternData of this.highPriorityPatterns) {
                if (patternData.pattern.test(fullText)) {
                    priorityBoost += patternData.weight;
                    matchedPatterns.push({ reason: patternData.reason, weight: patternData.weight });
                }
            }

            // Apply priority boost
            sentimentScore += priorityBoost;

            // Normalize score between 0 and 1
            sentimentScore = Math.max(0, Math.min(1, sentimentScore));

            // Determine priority
            const priority = this.determinePriority(sentimentScore, matchedPatterns, categories);

            // Extract symbols
            const symbols = this.extractSymbols(title, content);

            const analysis = {
                sentimentScore: Math.round(sentimentScore * 100) / 100,
                priority,
                matchedKeywords,
                matchedPatterns,
                categories: Array.from(categories),
                symbols,
                confidence: this.calculateConfidence(matchedKeywords.length, fullText.length),
                timestamp: new Date().toISOString()
            };

            this.logger.info(`Sentiment analysis completed for: ${title}`, { sentimentScore: analysis.sentimentScore, priority });

            return analysis;
        } catch (error) {
            this.logger.error(`Error analyzing notice sentiment: ${error.message}`);
            return {
                sentimentScore: 0.5,
                priority: 'normal',
                error: error.message
            };
        }
    }

    determinePriority(sentimentScore, matchedPatterns, categories) {
        // High priority conditions
        if (sentimentScore >= 0.8) {
            return 'high';
        }

        if (matchedPatterns.length > 0) {
            return 'high';
        }

        if (categories.has('financial') && sentimentScore >= 0.6) {
            return 'high';
        }

        // Medium priority conditions
        if (sentimentScore >= 0.6) {
            return 'medium';
        }

        if (categories.has('financial') || categories.has('corporate')) {
            return 'medium';
        }

        return 'normal';
    }

    extractSymbols(title, content) {
        const fullText = `${title} ${content}`;
        
        // Common NEPSE symbol patterns
        const symbolPatterns = [
            /\b[A-Z]{3,4}\b/g,  // 3-4 letter uppercase words
            /\b([A-Z]+)\s+Limited\b/gi,  // Company names ending with "Limited"
            /\b([A-Z]+)\s+Ltd\b/gi,  // Company names ending with "Ltd"
        ];

        const symbols = new Set();

        for (const pattern of symbolPatterns) {
            const matches = fullText.match(pattern);
            if (matches) {
                matches.forEach(match => {
                    // Clean up the match
                    const symbol = match.replace(/\s+(Limited|Ltd)/i, '').trim();
                    if (symbol.length >= 3 && symbol.length <= 4 && /^[A-Z]+$/.test(symbol)) {
                        symbols.add(symbol);
                    }
                });
            }
        }

        return Array.from(symbols);
    }

    calculateConfidence(keywordCount, textLength) {
        // Confidence based on keyword density and text length
        if (textLength === 0) return 0;
        
        const keywordDensity = keywordCount / (textLength / 100); // Keywords per 100 characters
        const baseConfidence = Math.min(0.9, keywordDensity * 0.3);
        
        // Adjust based on text length (longer texts are more reliable)
        const lengthFactor = Math.min(1, textLength / 200);
        
        return Math.round((baseConfidence + lengthFactor * 0.1) * 100) / 100;
    }

    async analyzeRecentNotices(hours = 48) {
        try {
            const notices = await this.db.getRecentNotices(hours);
            const analyzedNotices = [];

            for (const notice of notices) {
                const analysis = this.analyzeNotice(notice.title, notice.content);
                
                // Update the notice in database with analysis results
                await this.db.run(`
                    UPDATE official_notices 
                    SET sentiment_score = ?, priority = ?, symbols_affected = ?
                    WHERE id = ?
                `, [
                    analysis.sentimentScore,
                    analysis.priority,
                    analysis.symbols.join(','),
                    notice.id
                ]);

                analyzedNotices.push({
                    ...notice,
                    ...analysis
                });
            }

            this.logger.info(`Analyzed ${analyzedNotices.length} recent notices`);
            return analyzedNotices;
        } catch (error) {
            this.logger.error(`Error analyzing recent notices: ${error.message}`);
            return [];
        }
    }

    async getPositiveNoticesForSymbol(symbol, hours = 48, minScore = 0.6) {
        try {
            const notices = await this.db.getNoticesBySymbol(symbol, hours);
            
            const positiveNotices = notices.filter(notice => 
                notice.sentiment_score >= minScore && 
                ['high', 'medium'].includes(notice.priority)
            );

            return positiveNotices;
        } catch (error) {
            this.logger.error(`Error getting positive notices for ${symbol}: ${error.message}`);
            return [];
        }
    }

    async getMarketSentimentSummary(hours = 24) {
        try {
            const notices = await this.db.getRecentNotices(hours);
            
            if (notices.length === 0) {
                return {
                    totalNotices: 0,
                    averageSentiment: 0.5,
                    positiveCount: 0,
                    negativeCount: 0,
                    neutralCount: 0,
                    highPriorityCount: 0,
                    topSymbols: []
                };
            }

            const totalNotices = notices.length;
            const averageSentiment = notices.reduce((sum, notice) => sum + notice.sentiment_score, 0) / totalNotices;
            
            const positiveCount = notices.filter(n => n.sentiment_score > 0.6).length;
            const negativeCount = notices.filter(n => n.sentiment_score < 0.4).length;
            const neutralCount = totalNotices - positiveCount - negativeCount;
            const highPriorityCount = notices.filter(n => n.priority === 'high').length;

            // Count symbols mentioned
            const symbolCounts = {};
            notices.forEach(notice => {
                if (notice.symbols_affected) {
                    const symbols = notice.symbols_affected.split(',');
                    symbols.forEach(symbol => {
                        const cleanedSymbol = symbol.trim();
                        if (cleanedSymbol) {
                            symbolCounts[cleanedSymbol] = (symbolCounts[cleanedSymbol] || 0) + 1;
                        }
                    });
                }
            });

            const topSymbols = Object.entries(symbolCounts)
                .sort(([,a], [,b]) => b - a)
                .slice(0, 10)
                .map(([symbol, count]) => ({ symbol, mentionCount: count }));

            return {
                totalNotices,
                averageSentiment: Math.round(averageSentiment * 100) / 100,
                positiveCount,
                negativeCount,
                neutralCount,
                highPriorityCount,
                topSymbols
            };
        } catch (error) {
            this.logger.error(`Error getting market sentiment summary: ${error.message}`);
            return null;
        }
    }

    async getSentimentForSymbols(symbols, hours = 48) {
        try {
            const results = {};

            for (const symbol of symbols) {
                const notices = await this.getPositiveNoticesForSymbol(symbol, hours);
                const recentNotice = notices[0]; // Most recent positive notice

                results[symbol] = {
                    hasPositiveNotice: notices.length > 0,
                    recentNotice: recentNotice || null,
                    noticeCount: notices.length,
                    averageSentiment: notices.length > 0 
                        ? notices.reduce((sum, n) => sum + n.sentiment_score, 0) / notices.length 
                        : 0,
                    highestPriority: notices.length > 0 
                        ? notices.some(n => n.priority === 'high') ? 'high' : 'medium'
                        : 'normal'
                };
            }

            return results;
        } catch (error) {
            this.logger.error(`Error getting sentiment for symbols: ${error.message}`);
            return {};
        }
    }

    // Batch analysis for multiple notices
    async batchAnalyzeNotices(notices) {
        const results = [];

        for (const notice of notices) {
            try {
                const analysis = this.analyzeNotice(notice.title, notice.content);
                results.push({
                    ...notice,
                    ...analysis
                });
            } catch (error) {
                this.logger.error(`Error in batch analysis for notice ${notice.id}: ${error.message}`);
                results.push({
                    ...notice,
                    sentimentScore: 0.5,
                    priority: 'normal',
                    error: error.message
                });
            }
        }

        return results;
    }
}

module.exports = SentimentAnalysis;
