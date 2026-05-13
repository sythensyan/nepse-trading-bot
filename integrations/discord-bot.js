const { Client, GatewayIntentBits, EmbedBuilder, DiscordAPIError } = require('discord.js');
const Database = require('../core/database');
const TradeManager = require('../core/trade-manager');
const EntryAlgorithm = require('../core/entry-algorithm');
const winston = require('winston');
const moment = require('moment');
const cron = require('node-cron');

/**
 * Discord Bot Integration for NEPSE Trader Pro
 * 
 * This bot sends trading signals and reports to a Discord server.
 * It requires:
 * 1. A Discord bot token
 * 2. A Discord server (guild)
 * 3. A text channel in that server
 * 
 * Setup Instructions:
 * 1. Create a Discord bot at https://discord.com/developers/applications
 * 2. Add the bot to your server
 * 3. Get the channel ID where you want signals
 * 4. Configure in .env file
 */
class DiscordBot {
    constructor() {
        this.db = new Database();
        this.tradeManager = new TradeManager();
        this.entryAlgorithm = new EntryAlgorithm();
        
        // Discord configuration
        this.token = process.env.DISCORD_BOT_TOKEN;
        this.channelId = process.env.DISCORD_CHANNEL_ID;
        
        this.client = new Client({
            intents: [
                GatewayIntentBits.Guilds,
                GatewayIntentBits.GuildMessages
            ]
        });

        this.logger = winston.createLogger({
            level: 'info',
            format: winston.format.combine(
                winston.format.timestamp(),
                winston.format.json()
            ),
            transports: [
                new winston.transports.File({ filename: 'logs/discord-bot.log' }),
                new winston.transports.Console()
            ]
        });

        this.setupEventHandlers();
    }

    setupEventHandlers() {
        this.client.once('ready', () => {
            this.logger.info(`🤖 Discord bot logged in as ${this.client.user.tag}`);
            this.logger.info(`📡 Bot is ready to send signals to channel: ${this.channelId}`);
            this.scheduleDailyReport();
        });

        this.client.on('error', (error) => {
            this.logger.error(`Discord bot error: ${error.message}`);
        });

        this.client.on('disconnect', () => {
            this.logger.warn('Discord bot disconnected');
        });
    }

    async start() {
        try {
            if (!this.token) {
                throw new Error('DISCORD_BOT_TOKEN not found in environment variables');
            }
            
            if (!this.channelId) {
                throw new Error('DISCORD_CHANNEL_ID not found in environment variables');
            }

            await this.client.login(this.token);
            
            // Test connection
            const isConnected = await this.testConnection();
            if (!isConnected) {
                throw new Error('Failed to connect to Discord channel');
            }
            
            this.logger.info('✅ Discord bot connected successfully');
            return true;
        } catch (error) {
            this.logger.error(`❌ Failed to start Discord bot: ${error.message}`);
            throw error;
        }
    }

    async getChannel() {
        try {
            const channel = await this.client.channels.fetch(this.channelId);
            if (!channel) {
                throw new Error(`Channel ${this.channelId} not found`);
            }
            if (!channel.isTextBased()) {
                throw new Error(`Channel ${this.channelId} is not a text channel`);
            }
            return channel;
        } catch (error) {
            this.logger.error(`❌ Error getting Discord channel: ${error.message}`);
            throw error;
        }
    }

    async sendMessage(embed, content = '') {
        try {
            const channel = await this.getChannel();
            const message = await channel.send({ content, embeds: [embed] });
            
            this.logger.info(`✅ Discord message sent successfully to channel ${this.channelId}`);
            return message;
        } catch (error) {
            this.logger.error(`❌ Error sending Discord message: ${error.message}`);
            throw error;
        }
    }

    createBuySignalEmbed(buySignal, executionResult = null) {
        const embed = new EmbedBuilder()
            .setTitle(`🟢 BUY SIGNAL: ${buySignal.symbol}`)
            .setColor('#00ff00')
            .setTimestamp()
            .setFooter({ 
                text: 'NEPSE Trader Pro v1.0.0',
                iconURL: this.client.user?.displayAvatarURL()
            })
            .setThumbnail('https://i.imgur.com/8QKj8tL.png') // Green up arrow

        // Entry details
        embed.addFields(
            { name: '💰 Entry Price', value: `Rs. ${buySignal.currentPrice.toFixed(2)}`, inline: true },
            { name: '📊 Confidence', value: `${buySignal.confidenceScore}/100`, inline: true },
            { name: '📈 Volume', value: buySignal.currentVolume.toLocaleString(), inline: true }
        );

        // Technical indicators
        const indicators = buySignal.technicalData.indicators;
        embed.addFields(
            { name: '📈 RSI (14)', value: indicators.rsi ? indicators.rsi.toFixed(2) : 'N/A', inline: true },
            { name: '📊 EMA (9)', value: indicators.ema9 ? `Rs. ${indicators.ema9.toFixed(2)}` : 'N/A', inline: true },
            { name: '🔥 Volume Ratio', value: indicators.volumeRatio ? `${indicators.volumeRatio.toFixed(2)}x` : 'N/A', inline: true }
        );

        // Entry logic
        embed.addFields(
            { name: '🎯 Entry Logic', value: buySignal.entryLogic || 'No clear signals', inline: false }
        );

        // Sentiment information
        if (buySignal.sentimentData && buySignal.sentimentData.length > 0) {
            const recentNotice = buySignal.sentimentData[0];
            embed.addFields(
                { name: '📰 Recent Notice', value: recentNotice.title.substring(0, 100) + '...', inline: false },
                { name: '🔔 Priority', value: recentNotice.priority.toUpperCase(), inline: true },
                { name: '⏰ Notice Age', value: `${moment().diff(moment(recentNotice.published_date), 'hours')} hours ago`, inline: true }
            );
        }

        // Execution status
        if (executionResult) {
            if (executionResult.success) {
                embed.addFields(
                    { name: '✅ Status', value: 'POSITION OPENED', inline: true },
                    { name: '📦 Quantity', value: executionResult.quantity.toString(), inline: true },
                    { name: '💰 Position Value', value: `Rs. ${(executionResult.quantity * executionResult.entryPrice).toFixed(2)}`, inline: true }
                );
                embed.setColor('#00cc00');
            } else {
                embed.addFields(
                    { name: '❌ Status', value: 'EXECUTION FAILED', inline: true },
                    { name: '🚫 Error', value: executionResult.error || 'Unknown error', inline: false }
                );
                embed.setColor('#ff0000');
            }
        }

        return embed;
    }

    createSellSignalEmbed(exitResult) {
        const embed = new EmbedBuilder()
            .setTitle(`🔴 SELL SIGNAL: ${exitResult.symbol}`)
            .setColor('#ff0000')
            .setTimestamp()
            .setFooter({ 
                text: 'NEPSE Trader Pro v1.0.0',
                iconURL: this.client.user?.displayAvatarURL()
            })
            .setThumbnail('https://i.imgur.com/gKj8tL.png') // Red down arrow

        // Exit details
        embed.addFields(
            { name: '💰 Exit Price', value: `Rs. ${exitResult.exitPrice.toFixed(2)}`, inline: true },
            { name: '📊 Entry Price', value: `Rs. ${exitResult.entryPrice.toFixed(2)}`, inline: true },
            { name: '📦 Quantity', value: exitResult.quantity.toString(), inline: true }
        );

        // P&L information
        const pnlColor = exitResult.pnl >= 0 ? '#00ff00' : '#ff0000';
        const pnlEmoji = exitResult.pnl >= 0 ? '📈' : '📉';
        
        embed.addFields(
            { name: `${pnlEmoji} P&L`, value: `Rs. ${exitResult.pnl.toFixed(2)}`, inline: true },
            { name: `${pnlEmoji} Return %`, value: `${exitResult.pnlPercentage.toFixed(2)}%`, inline: true },
            { name: '📅 Holding Days', value: exitResult.holdingDays.toString(), inline: true }
        );

        // Exit reason
        embed.addFields(
            { name: '🎯 Exit Reason', value: exitResult.exitReason, inline: false }
        );

        // Color based on profit/loss
        embed.setColor(pnlColor);

        return embed;
    }

    createDailyReportEmbed(reportData) {
        const embed = new EmbedBuilder()
            .setTitle('📊 Daily Trading Report - NEPSE Trader Pro')
            .setColor('#0099ff')
            .setTimestamp()
            .setFooter({ 
                text: 'NEPSE Trader Pro v1.0.0',
                iconURL: this.client.user?.displayAvatarURL()
            })
            .setThumbnail('https://i.imgur.com/9QKj8tL.png') // Chart icon

        // Summary
        embed.addFields(
            { name: '📅 Report Date', value: moment().format('YYYY-MM-DD'), inline: true },
            { name: '💰 Active Positions', value: reportData.activePositions.toString(), inline: true },
            { name: '💵 Total Invested', value: `Rs. ${reportData.totalInvested.toFixed(2)}`, inline: true }
        );

        // P&L
        const pnlColor = reportData.unrealizedPnL >= 0 ? '#00ff00' : '#ff0000';
        const pnlEmoji = reportData.unrealizedPnL >= 0 ? '📈' : '📉';
        
        embed.addFields(
            { name: `${pnlEmoji} Unrealized P&L`, value: `Rs. ${reportData.unrealizedPnL.toFixed(2)}`, inline: true },
            { name: '📊 Win Rate (30d)', value: reportData.winRate || 'N/A', inline: true },
            { name: '📈 Avg Return (30d)', value: reportData.avgReturn || 'N/A', inline: true }
        );

        // Recent performance
        if (reportData.recentTrades > 0) {
            embed.addFields(
                { name: '📊 Recent Trades (30d)', value: reportData.recentTrades.toString(), inline: true },
                { name: '📅 Avg Holding Days', value: reportData.avgHoldingDays.toFixed(1), inline: true }
            );
        }

        // Active positions details
        if (reportData.positions && reportData.positions.length > 0) {
            const positionsList = reportData.positions.slice(0, 10).map(pos => {
                const emoji = pos.unrealized_pnl >= 0 ? '🟢' : '🔴';
                return `${emoji} **${pos.symbol}**: ${pos.unrealized_pnl_percentage.toFixed(2)}% (${pos.days_held}d)`;
            }).join('\n');

            embed.addFields(
                { name: '📋 Active Positions', value: positionsList || 'No active positions', inline: false }
            );
        }

        return embed;
    }

    createStartupEmbed() {
        const embed = new EmbedBuilder()
            .setTitle('🤖 NEPSE Trader Pro - Online')
            .setColor('#00ff00')
            .setTimestamp()
            .setFooter({ 
                text: 'NEPSE Trader Pro v1.0.0',
                iconURL: this.client.user?.displayAvatarURL()
            })
            .setThumbnail('https://i.imgur.com/7QKj8tL.png') // Robot icon

        embed.addFields(
            { name: '🚀 Status', value: 'Online and Ready', inline: true },
            { name: '📅 Started At', value: moment().format('YYYY-MM-DD HH:mm:ss'), inline: true },
            { name: '⚙️ Strategy', value: '14-Day Swing with 3% Trailing Stop', inline: false },
            { name: '🎯 Target', value: 'NEPSE (Nepal Stock Exchange)', inline: true },
            { name: '📡 Channel', value: `Connected to channel ${this.channelId}`, inline: true }
        );

        return embed;
    }

    createShutdownEmbed() {
        const embed = new EmbedBuilder()
            .setTitle('🛑 NEPSE Trader Pro - Offline')
            .setColor('#ff0000')
            .setTimestamp()
            .setFooter({ 
                text: 'NEPSE Trader Pro v1.0.0',
                iconURL: this.client.user?.displayAvatarURL()
            })

        embed.addFields(
            { name: '🔌 Status', value: 'Offline', inline: true },
            { name: '📅 Stopped At', value: moment().format('YYYY-MM-DD HH:mm:ss'), inline: true }
        );

        return embed;
    }

    createErrorEmbed(errorType, errorMessage, details = null) {
        const embed = new EmbedBuilder()
            .setTitle(`🚨 ${errorType}`)
            .setColor('#ff0000')
            .setTimestamp()
            .setFooter({ 
                text: 'NEPSE Trader Pro v1.0.0',
                iconURL: this.client.user?.displayAvatarURL()
            })

        embed.addFields(
            { name: '❌ Error', value: errorMessage, inline: false }
        );

        if (details) {
            embed.addFields(
                { name: '📋 Details', value: JSON.stringify(details, null, 2).substring(0, 1000), inline: false }
            );
        }

        return embed;
    }

    createMarketSentimentEmbed(sentimentData) {
        const embed = new EmbedBuilder()
            .setTitle('📰 Market Sentiment Summary')
            .setColor('#ff9900')
            .setTimestamp()
            .setFooter({ 
                text: 'NEPSE Trader Pro v1.0.0',
                iconURL: this.client.user?.displayAvatarURL()
            })

        // Overall sentiment
        const sentimentColor = sentimentData.averageSentiment >= 0.6 ? '#00ff00' : 
                              sentimentData.averageSentiment <= 0.4 ? '#ff0000' : '#ff9900';
        
        embed.addFields(
            { name: '📊 Total Notices', value: sentimentData.totalNotices.toString(), inline: true },
            { name: '📈 Avg Sentiment', value: `${(sentimentData.averageSentiment * 100).toFixed(1)}%`, inline: true },
            { name: '🔔 High Priority', value: sentimentData.highPriorityCount.toString(), inline: true }
        );

        // Sentiment breakdown
        embed.addFields(
            { name: '🟢 Positive', value: sentimentData.positiveCount.toString(), inline: true },
            { name: '🔴 Negative', value: sentimentData.negativeCount.toString(), inline: true },
            { name: '⚪ Neutral', value: sentimentData.neutralCount.toString(), inline: true }
        );

        // Top mentioned symbols
        if (sentimentData.topSymbols && sentimentData.topSymbols.length > 0) {
            const symbolsList = sentimentData.topSymbols.slice(0, 5).map(symbol => 
                `**${symbol.symbol}**: ${symbol.mentionCount} mentions`
            ).join('\n');

            embed.addFields(
                { name: '🔥 Top Mentioned Symbols', value: symbolsList, inline: false }
            );
        }

        embed.setColor(sentimentColor);
        return embed;
    }

    async sendBuySignal(buySignal, executionResult = null) {
        try {
            const embed = this.createBuySignalEmbed(buySignal, executionResult);
            await this.sendMessage(embed);
            
            this.logger.info(`🟢 Buy signal sent for ${buySignal.symbol} to Discord channel ${this.channelId}`);
        } catch (error) {
            this.logger.error(`❌ Error sending buy signal: ${error.message}`);
        }
    }

    async sendSellSignal(exitResult) {
        try {
            const embed = this.createSellSignalEmbed(exitResult);
            await this.sendMessage(embed);
            
            this.logger.info(`🔴 Sell signal sent for ${exitResult.symbol} to Discord channel ${this.channelId}`);
        } catch (error) {
            this.logger.error(`❌ Error sending sell signal: ${error.message}`);
        }
    }

    async sendDailyReport() {
        try {
            const stats = await this.tradeManager.getTradeManagerStats();
            const positions = await this.tradeManager.getCurrentPositionsValue();
            
            const reportData = {
                ...stats,
                positions: positions.positions
            };

            const embed = this.createDailyReportEmbed(reportData);
            await this.sendMessage(embed);
            
            this.logger.info('📊 Daily report sent to Discord');
        } catch (error) {
            this.logger.error(`❌ Error sending daily report: ${error.message}`);
        }
    }

    async sendMarketSentiment(sentimentData) {
        try {
            const embed = this.createMarketSentimentEmbed(sentimentData);
            await this.sendMessage(embed);
            
            this.logger.info('📰 Market sentiment sent to Discord');
        } catch (error) {
            this.logger.error(`❌ Error sending market sentiment: ${error.message}`);
        }
    }

    async sendError(errorType, errorMessage, details = null) {
        try {
            const embed = this.createErrorEmbed(errorType, errorMessage, details);
            await this.sendMessage(embed);
            
            this.logger.warn(`⚠️ Error notification sent: ${errorType}`);
        } catch (error) {
            this.logger.error(`❌ Error sending error notification: ${error.message}`);
        }
    }

    async sendStartupMessage() {
        try {
            const embed = this.createStartupEmbed();
            await this.sendMessage(embed);
            this.logger.info('🚀 Startup message sent to Discord');
        } catch (error) {
            this.logger.error(`❌ Error sending startup message: ${error.message}`);
        }
    }

    async sendShutdownMessage() {
        try {
            const embed = this.createShutdownEmbed();
            await this.sendMessage(embed);
            this.logger.info('🛑 Shutdown message sent to Discord');
        } catch (error) {
            this.logger.error(`❌ Error sending shutdown message: ${error.message}`);
        }
    }

    scheduleDailyReport() {
        // Schedule daily report at 3:15 PM NPT
        cron.schedule('15 15 * * 1-5', async () => {
            this.logger.info('📊 Scheduled daily report triggered');
            await this.sendDailyReport();
        }, {
            timezone: 'Asia/Kathmandu'
        });

        this.logger.info('📅 Daily report scheduled for 3:15 PM NPT on weekdays');
    }

    async testConnection() {
        try {
            const channel = await this.getChannel();
            await channel.send('🧪 NEPSE Trader Pro connection test successful');
            this.logger.info('✅ Discord connection test passed');
            return true;
        } catch (error) {
            this.logger.error(`❌ Discord connection test failed: ${error.message}`);
            return false;
        }
    }

    async stop() {
        try {
            await this.sendShutdownMessage();
            this.client.destroy();
            this.logger.info('🛑 Discord bot stopped');
        } catch (error) {
            this.logger.error(`❌ Error stopping Discord bot: ${error.message}`);
        }
    }
}

module.exports = DiscordBot;
