const axios = require('axios');
const cheerio = require('cheerio');
const Database = require('./database');
const winston = require('winston');
const moment = require('moment');

/**
 * NEPSE Data Scraper for NEPSE Trader Pro
 * 
 * Scrapes real-time stock prices and official notices from NEPSE
 * Runs every 2 minutes during market hours
 * Includes retry logic and error handling
 */
class NEPSEScraper {
    constructor() {
        this.db = new Database();
        this.baseURL = process.env.NEPSE_BASE_URL || 'https://nepse.com.np';
        this.marketHours = {
            start: process.env.MARKET_START_TIME || '11:00',
            end: process.env.MARKET_END_TIME || '15:00'
        };
        
        this.logger = winston.createLogger({
            level: 'info',
            format: winston.format.combine(
                winston.format.timestamp(),
                winston.format.json()
            ),
            transports: [
                new winston.transports.File({ filename: 'logs/scraper.log' }),
                new winston.transports.Console()
            ]
        });

        // Request headers to avoid being blocked
        this.headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.5',
            'Accept-Encoding': 'gzip, deflate',
            'Connection': 'keep-alive',
            'Upgrade-Insecure-Requests': '1'
        };
    }

    isMarketOpen() {
        const now = moment().format('HH:mm');
        const currentTime = moment(now, 'HH:mm');
        const marketStart = moment(this.marketHours.start, 'HH:mm');
        const marketEnd = moment(this.marketHours.end, 'HH:mm');
        
        // Check if it's a weekday
        const isWeekday = moment().day() >= 1 && moment().day() <= 5;
        
        return isWeekday && currentTime.isBetween(marketStart, marketEnd);
    }

    async makeRequest(url, retries = 3) {
        for (let i = 0; i < retries; i++) {
            try {
                const response = await axios.get(url, {
                    headers: this.headers,
                    timeout: 30000,
                    validateStatus: (status) => status < 500
                });
                return response;
            } catch (error) {
                this.logger.warn(`Request failed (attempt ${i + 1}/${retries}): ${error.message}`);
                if (i === retries - 1) {
                    throw error;
                }
                await this.sleep(2000 * (i + 1)); // Exponential backoff
            }
        }
    }

    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    async scrapeLivePrices() {
        try {
            this.logger.info('Starting NEPSE price scraping...');
            
            // NEPSE live prices endpoint
            const priceURL = `${this.baseURL}/api/nots`;
            const response = await this.makeRequest(priceURL);
            
            if (response.data && response.data.length > 0) {
                const processedData = await this.processPriceData(response.data);
                this.logger.info(`Successfully processed ${processedData.length} NEPSE stock prices`);
                return processedData;
            } else {
                this.logger.warn('No NEPSE price data received');
                return [];
            }
        } catch (error) {
            this.logger.error(`Error scraping NEPSE live prices: ${error.message}`);
            await this.db.logEvent('SCRAPER_ERROR', 'Failed to scrape NEPSE prices', error.message);
            return [];
        }
    }

    async processPriceData(rawData) {
        const processedData = [];
        
        for (const stock of rawData) {
            try {
                const {
                    symbol,
                    lastTradedPrice: price,
                    totalTradedQuantity: volume,
                    high,
                    low,
                    open,
                    close
                } = stock;

                if (symbol && price && volume) {
                    // Store in database
                    await this.db.insertStockPrice(
                        symbol,
                        parseFloat(price),
                        parseInt(volume),
                        parseFloat(high || price),
                        parseFloat(low || price),
                        parseFloat(open || price),
                        parseFloat(close || price)
                    );

                    processedData.push({
                        symbol,
                        price: parseFloat(price),
                        volume: parseInt(volume),
                        high: parseFloat(high || price),
                        low: parseFloat(low || price),
                        open: parseFloat(open || price),
                        close: parseFloat(close || price),
                        timestamp: moment().format('YYYY-MM-DD HH:mm:ss')
                    });
                }
            } catch (error) {
                this.logger.warn(`Error processing NEPSE stock data: ${error.message}`);
            }
        }

        return processedData;
    }

    async scrapeOfficialNotices() {
        try {
            this.logger.info('Starting NEPSE official notices scraping...');
            
            // NEPSE notices page
            const noticesURL = `${this.baseURL}/notices`;
            const response = await this.makeRequest(noticesURL);
            
            if (response.data) {
                const $ = cheerio.load(response.data);
                const notices = this.extractNotices($);
                
                // Process and store notices
                for (const notice of notices) {
                    await this.db.insertOfficialNotice(
                        notice.title,
                        notice.content,
                        notice.publishedDate,
                        notice.url,
                        notice.sentimentScore,
                        notice.priority,
                        notice.symbolsAffected
                    );
                }

                this.logger.info(`Successfully processed ${notices.length} NEPSE official notices`);
                return notices;
            } else {
                this.logger.warn('No NEPSE notice data received');
                return [];
            }
        } catch (error) {
            this.logger.error(`Error scraping NEPSE official notices: ${error.message}`);
            await this.db.logEvent('SCRAPER_ERROR', 'Failed to scrape NEPSE notices', error.message);
            return [];
        }
    }

    extractNotices($) {
        const notices = [];
        
        // Look for notice items - adjust selectors based on actual NEPSE website structure
        $('.notice-item, .notice-list-item, tr').each((index, element) => {
            try {
                const $element = $(element);
                const title = $element.find('.title, .notice-title, td:first-child').text().trim();
                const dateText = $element.find('.date, .notice-date, td:nth-child(2)').text().trim();
                const link = $element.find('a').attr('href');
                
                if (title && dateText) {
                    const publishedDate = this.parseDate(dateText);
                    const url = link ? (link.startsWith('http') ? link : `${this.baseURL}${link}`) : null;
                    
                    // Extract symbols from title
                    const symbolsAffected = this.extractSymbolsFromTitle(title);
                    
                    // Basic sentiment scoring
                    const sentimentScore = this.calculateSentimentScore(title);
                    const priority = this.determinePriority(title, sentimentScore);
                    
                    notices.push({
                        title,
                        content: title, // We'll fetch full content if needed
                        publishedDate,
                        url,
                        sentimentScore,
                        priority,
                        symbolsAffected
                    });
                }
            } catch (error) {
                this.logger.warn(`Error extracting NEPSE notice: ${error.message}`);
            }
        });

        return notices;
    }

    extractSymbolsFromTitle(title) {
        // Common NEPSE stock symbols pattern
        const symbolPattern = /\b[A-Z]{3,4}\b/g;
        const matches = title.match(symbolPattern);
        return matches ? matches.join(',') : '';
    }

    calculateSentimentScore(title) {
        const positiveKeywords = [
            'dividend', 'bonus', 'right', 'split', 'merger', 'acquisition',
            'profit', 'growth', 'expansion', 'contract', 'agreement', 'partnership',
            'quarterly', 'annual', 'report', 'result', 'announcement'
        ];
        
        const negativeKeywords = [
            'loss', 'default', 'suspension', 'delisting', 'bankruptcy', 'fraud',
            'investigation', 'penalty', 'fine', 'warning', 'decline', 'decrease'
        ];

        const lowerTitle = title.toLowerCase();
        let score = 0.5; // Neutral base score

        positiveKeywords.forEach(keyword => {
            if (lowerTitle.includes(keyword)) {
                score += 0.1;
            }
        });

        negativeKeywords.forEach(keyword => {
            if (lowerTitle.includes(keyword)) {
                score -= 0.2;
            }
        });

        return Math.max(0, Math.min(1, score)); // Clamp between 0 and 1
    }

    determinePriority(title, sentimentScore) {
        const highPriorityKeywords = [
            'dividend', 'bonus', 'right', 'split', 'merger', 'acquisition',
            'quarterly report', 'annual report', 'agm', 'egm'
        ];

        const lowerTitle = title.toLowerCase();
        
        for (const keyword of highPriorityKeywords) {
            if (lowerTitle.includes(keyword)) {
                return 'high';
            }
        }

        if (sentimentScore > 0.7) {
            return 'high';
        } else if (sentimentScore > 0.6) {
            return 'medium';
        } else {
            return 'normal';
        }
    }

    parseDate(dateText) {
        // Handle various date formats from NEPSE
        const formats = [
            'YYYY-MM-DD',
            'DD/MM/YYYY',
            'MM/DD/YYYY',
            'YYYY/MM/DD',
            'DD-MM-YYYY'
        ];

        for (const format of formats) {
            const parsed = moment(dateText, format, true);
            if (parsed.isValid()) {
                return parsed.format('YYYY-MM-DD HH:mm:ss');
            }
        }

        // If no format matches, try to parse naturally
        const natural = moment(dateText);
        return natural.isValid() ? natural.format('YYYY-MM-DD HH:mm:ss') : moment().format('YYYY-MM-DD HH:mm:ss');
    }

    async getTopVolumeStocks(limit = 15) {
        try {
            // Get today's prices and sort by volume
            const prices = await this.db.query(`
                SELECT symbol, SUM(volume) as total_volume, AVG(price) as avg_price
                FROM stock_prices 
                WHERE timestamp >= datetime('now', 'start of day')
                GROUP BY symbol 
                ORDER BY total_volume DESC 
                LIMIT ?
            `, [limit]);

            return prices;
        } catch (error) {
            this.logger.error(`Error getting top volume stocks: ${error.message}`);
            return [];
        }
    }

    async runScrapingCycle() {
        if (!this.isMarketOpen()) {
            this.logger.info('NEPSE market is closed. Skipping scraping cycle.');
            return { prices: [], notices: [] };
        }

        try {
            // Run both scrapers in parallel
            const [prices, notices] = await Promise.all([
                this.scrapeLivePrices(),
                this.scrapeOfficialNotices()
            ]);

            await this.db.logEvent('SCRAPER_SUCCESS', 'NEPSE scraping cycle completed', 
                `Prices: ${prices.length}, Notices: ${notices.length}`);

            return { prices, notices };
        } catch (error) {
            this.logger.error(`NEPSE scraping cycle failed: ${error.message}`);
            await this.db.logEvent('SCRAPER_ERROR', 'NEPSE scraping cycle failed', error.message);
            return { prices: [], notices: [] };
        }
    }

    async startContinuousScraping() {
        const intervalMinutes = parseInt(process.env.SCRAPER_INTERVAL_MINUTES) || 2;
        const intervalMs = intervalMinutes * 60 * 1000;

        this.logger.info(`Starting continuous NEPSE scraping every ${intervalMinutes} minutes`);

        const scrape = async () => {
            try {
                await this.runScrapingCycle();
            } catch (error) {
                this.logger.error(`Continuous NEPSE scraping error: ${error.message}`);
            }
        };

        // Run immediately
        await scrape();

        // Set up interval
        setInterval(scrape, intervalMs);
    }

    async cleanup() {
        // Clean old data to prevent database bloat
        try {
            // Keep only last 90 days of price data
            await this.db.run(`
                DELETE FROM stock_prices 
                WHERE timestamp < datetime('now', '-90 days')
            `);

            // Keep only last 30 days of notices
            await this.db.run(`
                DELETE FROM official_notices 
                WHERE published_date < datetime('now', '-30 days')
            `);

            // Keep only last 7 days of logs
            await this.db.run(`
                DELETE FROM bot_logs 
                WHERE timestamp < datetime('now', '-7 days')
            `);

            this.logger.info('NEPSE database cleanup completed');
        } catch (error) {
            this.logger.error(`NEPSE database cleanup failed: ${error.message}`);
        }
    }
}

module.exports = NEPSEScraper;
