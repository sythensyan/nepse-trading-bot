# 🤖 NEPSE Trader Pro

**Advanced NEPSE Swing Trading Bot with AI-Powered Analysis**

NEPSE Trader Pro is a sophisticated automated trading system designed specifically for the Nepal Stock Exchange (NEPSE). It implements a 14-day swing trading strategy with AI-powered technical and fundamental analysis, automated risk management, and real-time Discord notifications.

## 🎯 Key Features

### 🧠 **Super-Analysis Engine**
- **Technical Analysis**: RSI, EMA, Volume, MACD, Bollinger Bands
- **Sentiment Analysis**: AI-powered official notice analysis
- **Confidence Scoring**: 0-100 score for trade decisions
- **Multi-Timeframe Analysis**: Short-term and medium-term signals

### 🔄 **Automated Trading**
- **Smart Entry**: Price > EMA9 + RSI 45-65 + Volume 1.5x avg + Positive Notice
- **Intelligent Exits**: 3% trailing stop, 4% hard stop, 14-day max holding
- **Position Management**: Real-time P&L tracking and risk metrics
- **Portfolio Management**: Maximum 5 concurrent positions

### 📱 **Discord Integration**
- **Real-time Signals**: Buy/sell notifications with rich embeds
- **Daily Reports**: 3:15 PM NPT automated performance summaries
- **Market Analysis**: Sentiment summaries and watchlist updates
- **Error Alerts**: Immediate notifications of system issues

### 📊 **Analytics & Reporting**
- **Performance Tracking**: Win rate, average returns, Sharpe ratio
- **Risk Metrics**: Maximum drawdown, portfolio volatility
- **Export Options**: CSV, JSON, and Excel-compatible reports
- **Historical Analysis**: Trade history and pattern recognition

## 🚀 Quick Start

### Prerequisites
- Node.js 16.0.0 or higher
- Discord account and server
- Basic understanding of trading concepts

### Installation

1. **Clone and Setup**
```bash
git clone <repository-url>
cd NEPSE-Trader-Pro
npm run setup
```

2. **Configure Discord**
```bash
# Follow docs/DISCORD_SETUP.md for detailed instructions
cp .env.example .env
# Edit .env with your Discord bot token and channel ID
```

3. **Initialize Database**
```bash
npm run setup-db
```

4. **Start the Bot**
```bash
npm start
```

## 📁 Project Structure

```
NEPSE-Trader-Pro/
├── 🤖 bot/
│   └── index.js                    # Main bot entry point
├── 🧠 core/
│   ├── database.js                 # Database operations
│   ├── scraper.js                  # NEPSE data scraping
│   ├── technical-analysis.js       # RSI, EMA, indicators
│   ├── sentiment-analysis.js       # Notice sentiment scoring
│   ├── entry-algorithm.js          # Buy signal logic
│   ├── trade-manager.js            # Position management
│   └── reporting.js                # Analytics and reports
├── 🔗 integrations/
│   └── discord-bot.js              # Discord interface
├── 🛠️ scripts/
│   ├── setup-database.js          # Database initialization
│   ├── setup.sh                   # Automated setup
│   └── start.sh                   # Production startup
├── 📚 docs/
│   └── DISCORD_SETUP.md           # Discord setup guide
├── 💾 data/                        # SQLite database
├── 📝 logs/                        # Application logs
├── 📊 reports/                     # Generated reports
└── ⚙️ .env.example                # Configuration template
```

## ⚙️ Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `DISCORD_BOT_TOKEN` | Required | Your Discord bot token |
| `DISCORD_CHANNEL_ID` | Required | Channel ID for signals |
| `DATABASE_URL` | `./data/trading_bot.db` | Database path |
| `WATCHLIST_SIZE` | 15 | Number of stocks to monitor |
| `TRAILING_STOP_PERCENT` | 3 | Trailing stop percentage |
| `STOP_LOSS_PERCENT` | 4 | Hard stop-loss percentage |
| `MAX_TRADE_DAYS` | 14 | Maximum holding period |

### Trading Parameters

```env
# Strategy Configuration
WATCHLIST_SIZE=15              # Top volume stocks to monitor
RSI_PERIOD=14                  # RSI calculation period
EMA_PERIOD=9                   # EMA calculation period
VOLUME_MULTIPLIER=1.5           # Minimum volume requirement
MIN_CONFIDENCE_SCORE=60         # Minimum score for entry

# Risk Management
MAX_POSITIONS=5                # Maximum concurrent trades
TRAILING_STOP_PERCENT=3        # Trailing stop from peak
STOP_LOSS_PERCENT=4            # Hard stop-loss
MAX_TRADE_DAYS=14              # Maximum holding period
```

## 📈 Trading Strategy

### Entry Conditions (Buy Signal)

**Technical Requirements:**
- ✅ Price > 9-day EMA (uptrend confirmation)
- ✅ RSI between 45-65 (trending, not exhausted)
- ✅ Volume > 1.5x 10-day average (institutional interest)

**Fundamental Requirements:**
- ✅ Positive official notice within 48 hours
- ✅ Sentiment score above minimum threshold
- ✅ Minimum 60/100 confidence score

### Exit Strategy

**Primary Exit - Trailing Stop:**
- Trigger: 3% drop from post-entry peak
- Purpose: Protect gains while allowing upside

**Safety Exit - Time Limit:**
- Trigger: 14 calendar days elapsed
- Purpose: Capital recycling

**Protection Exit - Hard Stop:**
- Trigger: 4% drop from entry price
- Purpose: Catastrophic loss protection

## 📱 Discord Integration

### What You'll Receive

**🟢 Buy Signals:**
```
🟢 BUY SIGNAL: NABIL
💰 Entry Price: Rs. 850.00
📊 Confidence: 85/100
🎯 Entry Logic: Bullish EMA + Optimal RSI + High Volume + High Priority Notice
```

**🔴 Sell Signals:**
```
🔴 SELL SIGNAL: NABIL
💰 Exit Price: Rs. 877.50
📈 Return %: +3.24%
🎯 Exit Reason: TRAILING_STOP: Trailing stop triggered at 3.00% below peak
```

**📊 Daily Reports:**
```
📊 Daily Trading Report - NEPSE Trader Pro
💰 Active Positions: 3
💵 Total Invested: Rs. 25,500.00
📊 Win Rate (30d): 68.5%
```

### Discord Setup

See **[docs/DISCORD_SETUP.md](docs/DISCORD_SETUP.md)** for complete step-by-step instructions.

## 🔄 Automated Schedule

### Market Hours (Asia/Kathmandu Time)
- **10:55 AM** - Pre-market setup and sentiment analysis
- **Every 2 minutes** - Market monitoring and signal generation (11:00 AM - 3:00 PM)
- **3:15 PM** - Daily report generation
- **3:30 PM** - Post-market analysis

### Automated Tasks
- **Daily 2:00 AM** - Database cleanup and maintenance
- **Sunday 6:00 PM** - Weekly performance report
- **1st of Month 9:00 AM** - Monthly comprehensive report

## 📊 Performance Analytics

### Key Metrics
- **Win Rate**: Percentage of profitable trades
- **Average Return**: Mean return per trade
- **Sharpe Ratio**: Risk-adjusted performance measure
- **Maximum Drawdown**: Largest peak-to-trough decline
- **Holding Period**: Average days in positions

### Reports Available
- **Daily**: Position summary and P&L
- **Weekly**: Performance analysis and trends
- **Monthly**: Comprehensive review and statistics
- **Custom**: CSV exports for Excel analysis

## 🛠️ Development

### Running in Development
```bash
npm run dev    # With nodemon for auto-restart
npm test       # Run tests (when implemented)
```

### Database Management
```bash
npm run setup-db    # Initialize/reset database
```

### Monitoring
```bash
# Real-time logs
tail -f logs/combined.log

# Error tracking
tail -f logs/error.log

# Discord bot logs
tail -f logs/discord-bot.log
```

## 🚀 Deployment

### GitHub Actions (Serverless)
```yaml
# .github/workflows/deploy.yml
# Automated deployment during market hours
# Environment variables stored in GitHub Secrets
```

### VPS Deployment
```bash
# Install PM2 for process management
npm install -g pm2

# Start with PM2
pm2 start bot/index.js --name nepse-trader-pro

# Monitor
pm2 monit
```

### Environment Configuration
- **Development**: Local SQLite, verbose logging
- **Production**: Optimized settings, error-only logging
- **Testing**: Mock data, isolated database

## 🔒 Security & Risk Management

### Security Measures
- **Token Protection**: Never share Discord bot token
- **Environment Variables**: Sensitive data in .env only
- **Database Security**: Local SQLite with encryption options
- **API Rate Limiting**: Built-in retry logic and backoff

### Risk Management
- **Position Sizing**: Equal weight, confidence-based sizing
- **Diversification**: Sector limits and volume filters
- **Stop-Loss**: Multiple layers of protection
- **Time Limits**: Prevents overexposure

## 🐛 Troubleshooting

### Common Issues

**Discord Bot Not Responding**
```bash
# Check token and permissions
node -e "console.log(require('dotenv').config().DISCORD_BOT_TOKEN)"

# Verify channel ID and bot permissions
# See docs/DISCORD_SETUP.md for detailed steps
```

**Database Connection Issues**
```bash
# Check database file permissions
ls -la data/trading_bot.db

# Recreate database
npm run setup-db
```

**Scraping Failures**
```bash
# Check NEPSE API availability
curl -I https://nepse.com.np

# Review scraper logs
tail -f logs/scraper.log
```

### Log Analysis
```bash
# Real-time monitoring
tail -f logs/combined.log

# Error tracking
grep -i error logs/combined.log

# Performance metrics
grep "trading cycle" logs/combined.log | tail -10
```

## 📈 Performance Optimization

### Database Optimization
- **Indexes**: Optimized for time-series queries
- **Cleanup**: Automated old data removal
- **Caching**: Technical indicators cached for reuse

### Memory Management
- **Connection Pooling**: Reuse database connections
- **Batch Processing**: Process multiple symbols together
- **Garbage Collection**: Regular memory cleanup

### Network Efficiency
- **Request Batching**: Minimize API calls
- **Compression**: gzip for all HTTP requests
- **Rate Limiting**: Respect NEPSE API limits

## 🤝 Contributing

1. Fork the repository
2. Create feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open Pull Request

### Development Guidelines
- Follow CommonJS module pattern
- Use async/await for asynchronous operations
- Implement comprehensive error handling
- Add unit tests for new features
- Update documentation for API changes

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## ⚠️ Important Disclaimer

**⚠️ FINANCIAL RISK WARNING**

This is an automated trading system that involves substantial financial risk:

- **Risk of Loss**: Trading stocks can result in significant financial loss
- **No Guarantee**: Past performance does not guarantee future results
- **Market Risk**: NEPSE market volatility and system risks
- **Technical Risk**: Bot failures, API issues, network problems

**⚠️ USE AT YOUR OWN RISK**

- Start with paper trading before using real money
- Monitor the bot's activities closely
- Understand the strategy before deployment
- Ensure compliance with local regulations
- The developers are not responsible for financial losses

**⚠️ RECOMMENDATIONS**

- Use with a demo account first
- Start with small position sizes
- Keep manual override capabilities
- Regular backup of trading data
- Stay informed about market conditions

## 📞 Support

For issues and questions:
- **GitHub Issues**: Report bugs and request features
- **Documentation**: Check README.md and docs/ folder
- **Discord Setup**: See docs/DISCORD_SETUP.md
- **Community**: Join our Discord community (if available)

---

**Built with ❤️ for the NEPSE trading community**

**Bot Name**: NEPSE Trader Pro  
**Version**: 1.0.0  
**Target**: Nepal Stock Exchange (NEPSE)  
**Strategy**: 14-Day Swing with AI Analysis
