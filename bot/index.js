require('dotenv').config();
const winston = require('winston');
const cron = require('node-cron');
const moment = require('moment');

// Import modules
const Database = require('../core/database');
const NEPSEScraper = require('../core/scraper');
const TechnicalAnalysis = require('../core/technical-analysis');
const SentimentAnalysis = require('../core/sentiment-analysis');
const EntryAlgorithm = require('../core/entry-algorithm');
const TradeManager = require('../core/trade-manager');
const DiscordBot = require('../integrations/discord-bot');
const Reporting = require('../core/reporting');

/**
 * NEPSE Trader Pro - Advanced Swing Trading Bot
 * 
 * Bot Name: NEPSE Trader Pro
 * Strategy: 14-day swing trading with AI-powered analysis
 * Target: NEPSE (Nepal Stock Exchange)
 * 
 * Features:
 * - Real-time price scraping and analysis
 * - Sentiment analysis of official notices
 * - Automated entry/exit with trailing stops
 * - Discord notifications with rich embeds
 * - Comprehensive reporting and analytics
 */
class NEPSETraderPro {
    constructor() {
        this.botName = 'NEPSE Trader Pro';
        this.version = '1.0.0';
        this.isRunning = false;
        this.components = {};
        
        // Setup logging
        this.setupLogging();
        
        this.logger.info(`🤖 ${this.botName} v${this.version} initializing...`);
    }

    setupLogging() {
        // Ensure logs directory exists
        const fs = require('fs');
        const logsDir = './logs';
        if (!fs.existsSync(logsDir)) {
            fs.mkdirSync(logsDir, { recursive: true });
        }

        this.logger = winston.createLogger({
            level: 'info',
            format: winston.format.combine(
                winston.format.timestamp(),
                winston.format.errors({ stack: true }),
                winston.format.json()
            ),
            defaultMeta: { service: 'nepse-trader-pro' },
            transports: [
                new winston.transports.File({ filename: 'logs/error.log', level: 'error' }),
                new winston.transports.File({ filename: 'logs/combined.log' }),
                new winston.transports.Console({
                    format: winston.format.combine(
                        winston.format.colorize(),
                        winston.format.printf(({ timestamp, level, message, service }) => {
                            return `${timestamp} [${service}] ${level}: ${message}`;
                        })
                    )
                })
            ]
        });
    }

    async initialize() {
        try {
            this.logger.info(`🔧 Initializing ${this.botName} components...`);

            // Initialize database
            this.components.db = new Database();
            this.logger.info('✅ Database initialized');

            // Initialize core components
            this.components.scraper = new NEPSEScraper();
            this.components.technicalAnalysis = new TechnicalAnalysis();
            this.components.sentimentAnalysis = new SentimentAnalysis();
            this.components.entryAlgorithm = new EntryAlgorithm();
            this.components.tradeManager = new TradeManager();
            this.components.reporting = new Reporting();

            // Initialize Discord bot
            this.components.discordBot = new DiscordBot();
            await this.components.discordBot.start();
            this.logger.info('✅ Discord bot connected and ready');

            // Send startup message
            await this.components.discordBot.sendStartupMessage();

            this.logger.info(`🚀 ${this.botName} components initialized successfully`);
            return true;
        } catch (error) {
            this.logger.error(`❌ Initialization failed: ${error.message}`);
            throw error;
        }
    }

    async start() {
        try {
            if (this.isRunning) {
                this.logger.warn('⚠️ Bot is already running');
                return;
            }

            this.logger.info(`🚀 Starting ${this.botName}...`);

            // Initialize components
            await this.initialize();

            // Set up scheduled tasks
            this.setupScheduledTasks();

            // Start continuous processes
            await this.startContinuousProcesses();

            this.isRunning = true;
            this.logger.info(`✅ ${this.botName} started successfully`);

            // Send a daily report now if market is already closed (catches missed reports)
            const marketStatus = this.getMarketStatus();
            if (!marketStatus.isOpen) {
                this.logger.info('📊 Market is closed - sending daily report now...');
                await this.triggerDailyReport();
            }

            // Graceful shutdown handlers
            this.setupGracefulShutdown();

        } catch (error) {
            this.logger.error(`❌ Failed to start bot: ${error.message}`);
            await this.shutdown();
            process.exit(1);
        }
    }

    setupScheduledTasks() {
        this.logger.info('⏰ Setting up automated trading schedule...');

        // Market hours monitoring - every 2 minutes during market hours
        cron.schedule('*/2 11-14 * * 1-5', async () => {
            try {
                await this.runMarketCycle();
            } catch (error) {
                this.logger.error(`Market cycle error: ${error.message}`);
            }
        }, {
            timezone: 'Asia/Kathmandu'
        });

        // Pre-market setup - 10:55 AM
        cron.schedule('55 10 * * 1-5', async () => {
            try {
                await this.runPreMarketSetup();
            } catch (error) {
                this.logger.error(`Pre-market setup error: ${error.message}`);
            }
        }, {
            timezone: 'Asia/Kathmandu'
        });

        // Post-market analysis - 3:30 PM
        cron.schedule('30 15 * * 1-5', async () => {
            try {
                await this.runPostMarketAnalysis();
            } catch (error) {
                this.logger.error(`Post-market analysis error: ${error.message}`);
            }
        }, {
            timezone: 'Asia/Kathmandu'
        });

        // Weekly report - Sunday 6 PM
        cron.schedule('0 18 * * 0', async () => {
            try {
                const weeklyReport = await this.components.reporting.generateWeeklyReport();
                this.logger.info('📊 Weekly report generated');
            } catch (error) {
                this.logger.error(`Weekly report error: ${error.message}`);
            }
        }, {
            timezone: 'Asia/Kathmandu'
        });

        // Monthly report - 1st of month 9 AM
        cron.schedule('0 9 1 * *', async () => {
            try {
                const monthlyReport = await this.components.reporting.generateMonthlyReport();
                this.logger.info('📊 Monthly report generated');
            } catch (error) {
                this.logger.error(`Monthly report error: ${error.message}`);
            }
        }, {
            timezone: 'Asia/Kathmandu'
        });

        // Database cleanup - Daily 2 AM
        cron.schedule('0 2 * * *', async () => {
            try {
                await this.components.scraper.cleanup();
                await this.components.reporting.cleanupOldReports();
                this.logger.info('🧹 Database cleanup completed');
            } catch (error) {
                this.logger.error(`Cleanup error: ${error.message}`);
            }
        }, {
            timezone: 'Asia/Kathmandu'
        });

        this.logger.info('✅ Automated trading schedule configured');
    }

    async startContinuousProcesses() {
        this.logger.info('🔄 Starting continuous market monitoring...');

        // Start continuous scraping
        this.components.scraper.startContinuousScraping();

        this.logger.info('✅ Continuous monitoring started');
    }

    async runMarketCycle() {
        try {
            this.logger.info('📊 Running automated trading cycle...');

            // 1. Scrape latest market data
            const scrapeResult = await this.components.scraper.runScrapingCycle();
            
            if (scrapeResult.prices.length === 0) {
                this.logger.warn('No price data available, skipping cycle');
                return;
            }

            // 2. Monitor active trades for exit signals
            const tradeManagerResult = await this.components.tradeManager.runTradeManager();

            // 3. Scan for new entry opportunities
            const entryResult = await this.components.entryAlgorithm.runEntryAlgorithm();

            // 4. Send Discord notifications for exits
            if (tradeManagerResult.exits && tradeManagerResult.exits.length > 0) {
                for (const exit of tradeManagerResult.exits) {
                    if (exit.success) {
                        await this.components.discordBot.sendSellSignal(exit);
                    }
                }
            }

            // 5. Send Discord notifications for new entries
            if (entryResult.signals && entryResult.signals.length > 0) {
                for (const signal of entryResult.signals) {
                    await this.components.discordBot.sendBuySignal(signal);
                }
            }

            this.logger.info('✅ Trading cycle completed');
        } catch (error) {
            this.logger.error(`Trading cycle failed: ${error.message}`);
            
            // Send error notification to Discord
            await this.components.discordBot.sendError(
                'TRADING_CYCLE_ERROR',
                'Automated trading cycle failed',
                { error: error.message, timestamp: new Date().toISOString() }
            );
        }
    }

    async runPreMarketSetup() {
        try {
            this.logger.info('🌅 Running pre-market analysis...');

            // Update watchlist with latest volume data
            await this.components.entryAlgorithm.updateWatchlist();

            // Analyze recent notices for sentiment
            await this.components.sentimentAnalysis.analyzeRecentNotices(48);

            // Send market sentiment summary to Discord
            const sentimentData = await this.components.sentimentAnalysis.getMarketSentimentSummary(24);
            await this.components.discordBot.sendMarketSentiment(sentimentData);

            this.logger.info('✅ Pre-market analysis completed');
        } catch (error) {
            this.logger.error(`Pre-market setup failed: ${error.message}`);
        }
    }

    async runPostMarketAnalysis() {
        try {
            this.logger.info('🌆 Running post-market analysis...');

            // Generate daily report
            const dailyReport = await this.components.reporting.generateDailyReport();

            // Generate CSV export for analysis
            await this.components.reporting.generateCSVReport('daily', 1);

            // Send daily report to Discord
            await this.components.discordBot.sendDailyReport();
            this.logger.info('📊 Daily report sent to Discord');

            this.logger.info('✅ Post-market analysis completed');
        } catch (error) {
            this.logger.error(`Post-market analysis failed: ${error.message}`);
        }
    }

    /**
     * Manually trigger the daily report (useful for testing or missed reports)
     */
    async triggerDailyReport() {
        try {
            this.logger.info('📊 Manually triggering daily report...');
            await this.components.discordBot.sendDailyReport();
            this.logger.info('✅ Manual daily report sent');
        } catch (error) {
            this.logger.error(`Manual daily report failed: ${error.message}`);
        }
    }

    setupGracefulShutdown() {
        const shutdown = async (signal) => {
            this.logger.info(`🛑 Received ${signal}, shutting down gracefully...`);
            await this.shutdown();
            process.exit(0);
        };

        process.on('SIGTERM', () => shutdown('SIGTERM'));
        process.on('SIGINT', () => shutdown('SIGINT'));
    }

    async shutdown() {
        try {
            if (!this.isRunning) {
                return;
            }

            this.logger.info(`🛑 Shutting down ${this.botName}...`);

            // Send shutdown message to Discord
            if (this.components.discordBot) {
                await this.components.discordBot.sendShutdownMessage();
                await this.components.discordBot.stop();
            }

            // Close database connection
            if (this.components.db) {
                this.components.db.close();
            }

            this.isRunning = false;
            this.logger.info(`✅ ${this.botName} shutdown completed`);
        } catch (error) {
            this.logger.error(`❌ Error during shutdown: ${error.message}`);
        }
    }

    async getStatus() {
        try {
            const status = {
                botName: this.botName,
                version: this.version,
                isRunning: this.isRunning,
                timestamp: new Date().toISOString(),
                components: {},
                marketStatus: this.getMarketStatus()
            };

            if (this.components.tradeManager) {
                status.components.tradeManager = await this.components.tradeManager.getTradeManagerStats();
            }

            if (this.components.db) {
                const activeTrades = await this.components.db.getActiveTrades();
                status.components.activeTrades = activeTrades.length;
            }

            return status;
        } catch (error) {
            this.logger.error(`Error getting status: ${error.message}`);
            return { error: error.message };
        }
    }

    getMarketStatus() {
        const now = moment();
        const isWeekday = now.day() >= 1 && now.day() <= 5;
        const marketStart = moment('11:00', 'HH:mm');
        const marketEnd = moment('15:00', 'HH:mm');
        const currentTime = moment(now.format('HH:mm'), 'HH:mm');

        return {
            isOpen: isWeekday && currentTime.isBetween(marketStart, marketEnd),
            isWeekday,
            currentTime: now.format('HH:mm'),
            marketHours: `${marketStart.format('HH:mm')} - ${marketEnd.format('HH:mm')}`,
            timezone: 'Asia/Kathmandu'
        };
    }
}

// Main execution
async function main() {
    const bot = new NEPSETraderPro();
    
    try {
        await bot.start();
        
        // Keep the process running
        process.stdin.resume();
        
    } catch (error) {
        console.error('Fatal error:', error);
        process.exit(1);
    }
}

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
    console.error('Uncaught Exception:', error);
    process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
    process.exit(1);
});

// Export for testing
module.exports = NEPSETraderPro;

// Run if called directly
if (require.main === module) {
    main();
}
