const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

/**
 * Database Manager for NEPSE Trader Pro
 * 
 * Handles all database operations for the trading bot including:
 * - Stock price data storage
 * - Trade management
 * - Official notices
 * - Technical indicators cache
 * - Performance analytics
 */
class Database {
    constructor() {
        this.dbPath = process.env.DATABASE_URL || './data/trading_bot.db';
        this.ensureDataDirectory();
        this.db = new sqlite3.Database(this.dbPath);
        this.setupForeignKeys();
    }

    ensureDataDirectory() {
        const dataDir = path.dirname(this.dbPath);
        if (!fs.existsSync(dataDir)) {
            fs.mkdirSync(dataDir, { recursive: true });
        }
    }

    setupForeignKeys() {
        this.db.run('PRAGMA foreign_keys = ON');
    }

    // Generic query method
    query(sql, params = []) {
        return new Promise((resolve, reject) => {
            this.db.all(sql, params, (err, rows) => {
                if (err) {
                    reject(err);
                } else {
                    resolve(rows);
                }
            });
        });
    }

    // Generic run method for INSERT, UPDATE, DELETE
    run(sql, params = []) {
        return new Promise((resolve, reject) => {
            this.db.run(sql, params, function(err) {
                if (err) {
                    reject(err);
                } else {
                    resolve({ id: this.lastID, changes: this.changes });
                }
            });
        });
    }

    // Stock Prices Methods
    async insertStockPrice(symbol, price, volume, high, low, open, close) {
        const sql = `
            INSERT OR REPLACE INTO stock_prices 
            (symbol, price, volume, high, low, open, close, timestamp)
            VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
        `;
        return this.run(sql, [symbol, price, volume, high, low, open, close]);
    }

    async getLatestPrices(symbol, limit = 50) {
        const sql = `
            SELECT * FROM stock_prices 
            WHERE symbol = ? 
            ORDER BY timestamp DESC 
            LIMIT ?
        `;
        return this.query(sql, [symbol, limit]);
    }

    async getPriceHistory(symbol, days = 30) {
        const sql = `
            SELECT * FROM stock_prices 
            WHERE symbol = ? AND timestamp >= datetime('now', '-${days} days')
            ORDER BY timestamp ASC
        `;
        return this.query(sql, [symbol]);
    }

    // Official Notices Methods
    async insertOfficialNotice(title, content, publishedDate, url, sentimentScore = 0, priority = 'normal', symbolsAffected = '') {
        const sql = `
            INSERT OR IGNORE INTO official_notices 
            (title, content, published_date, url, sentiment_score, priority, symbols_affected)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `;
        return this.run(sql, [title, content, publishedDate, url, sentimentScore, priority, symbolsAffected]);
    }

    async getRecentNotices(hours = 48) {
        const sql = `
            SELECT * FROM official_notices 
            WHERE published_date >= datetime('now', '-${hours} hours')
            ORDER BY published_date DESC
        `;
        return this.query(sql);
    }

    async getNoticesBySymbol(symbol, hours = 48) {
        const sql = `
            SELECT * FROM official_notices 
            WHERE (symbols_affected LIKE ? OR title LIKE ?) 
            AND published_date >= datetime('now', '-${hours} hours')
            ORDER BY published_date DESC
        `;
        const searchTerm = `%${symbol}%`;
        return this.query(sql, [searchTerm, searchTerm]);
    }

    // Active Trades Methods
    async insertActiveTrade(symbol, entryPrice, quantity, confidenceScore, entryLogic) {
        const stopLossPrice = entryPrice * (1 - (process.env.STOP_LOSS_PERCENT || 4) / 100);
        const sql = `
            INSERT INTO active_trades 
            (symbol, entry_price, quantity, current_high, trailing_stop_price, stop_loss_price, confidence_score, entry_logic)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `;
        return this.run(sql, [symbol, entryPrice, quantity, entryPrice, entryPrice, stopLossPrice, confidenceScore, entryLogic]);
    }

    async getActiveTrades() {
        const sql = `
            SELECT * FROM active_trades 
            WHERE status = 'active'
            ORDER BY entry_date DESC
        `;
        return this.query(sql);
    }

    async getActiveTradeBySymbol(symbol) {
        const sql = `
            SELECT * FROM active_trades 
            WHERE symbol = ? AND status = 'active'
            ORDER BY entry_date DESC
            LIMIT 1
        `;
        const trades = await this.query(sql, [symbol]);
        return trades.length > 0 ? trades[0] : null;
    }

    async updateTradeHighPrice(tradeId, newHigh, trailingStopPrice) {
        const sql = `
            UPDATE active_trades 
            SET current_high = ?, trailing_stop_price = ?, updated_at = datetime('now')
            WHERE id = ?
        `;
        return this.run(sql, [newHigh, trailingStopPrice, tradeId]);
    }

    async closeTrade(tradeId, exitReason) {
        const sql = `
            UPDATE active_trades 
            SET status = 'closed', exit_reason = ?, updated_at = datetime('now')
            WHERE id = ?
        `;
        return this.run(sql, [exitReason, tradeId]);
    }

    // Trade History Methods
    async insertTradeHistory(trade) {
        const sql = `
            INSERT INTO trade_history 
            (symbol, entry_price, exit_price, entry_date, exit_date, quantity, pnl, pnl_percentage, 
             exit_reason, confidence_score, entry_logic, holding_days)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;
        return this.run(sql, [
            trade.symbol,
            trade.entry_price,
            trade.exit_price,
            trade.entry_date,
            trade.exit_date,
            trade.quantity,
            trade.pnl,
            trade.pnl_percentage,
            trade.exit_reason,
            trade.confidence_score,
            trade.entry_logic,
            trade.holding_days
        ]);
    }

    async getTradeHistory(days = 30) {
        const sql = `
            SELECT * FROM trade_history 
            WHERE exit_date >= datetime('now', '-${days} days')
            ORDER BY exit_date DESC
        `;
        return this.query(sql);
    }

    // Technical Indicators Methods
    async insertTechnicalIndicator(symbol, indicatorType, period, value) {
        const sql = `
            INSERT OR REPLACE INTO technical_indicators 
            (symbol, indicator_type, period, value, timestamp)
            VALUES (?, ?, ?, ?, datetime('now'))
        `;
        return this.run(sql, [symbol, indicatorType, period, value]);
    }

    async getLatestIndicator(symbol, indicatorType, period) {
        const sql = `
            SELECT value FROM technical_indicators 
            WHERE symbol = ? AND indicator_type = ? AND period = ?
            ORDER BY timestamp DESC
            LIMIT 1
        `;
        const result = await this.query(sql, [symbol, indicatorType, period]);
        return result.length > 0 ? result[0].value : null;
    }

    // Watchlist Methods
    async addToWatchlist(symbol) {
        const sql = `
            INSERT OR IGNORE INTO watchlist (symbol)
            VALUES (?)
        `;
        return this.run(sql, [symbol]);
    }

    async getWatchlist() {
        const sql = `
            SELECT * FROM watchlist 
            WHERE is_active = 1
            ORDER BY avg_volume_10d DESC
        `;
        return this.query(sql);
    }

    async updateWatchlistVolume(symbol, avgVolume) {
        const sql = `
            UPDATE watchlist 
            SET avg_volume_10d = ?, last_updated = datetime('now')
            WHERE symbol = ?
        `;
        return this.run(sql, [avgVolume, symbol]);
    }

    // Bot Logs Methods
    async logEvent(logType, message, details = '') {
        const sql = `
            INSERT INTO bot_logs (log_type, message, details)
            VALUES (?, ?, ?)
        `;
        return this.run(sql, [logType, message, details]);
    }

    async getRecentLogs(hours = 24, logType = null) {
        let sql = `
            SELECT * FROM bot_logs 
            WHERE timestamp >= datetime('now', '-${hours} hours')
        `;
        const params = [];
        
        if (logType) {
            sql += ' AND log_type = ?';
            params.push(logType);
        }
        
        sql += ' ORDER BY timestamp DESC';
        
        return this.query(sql, params);
    }

    // Analytics Methods
    async getPNLSummary(days = 30) {
        const sql = `
            SELECT 
                COUNT(*) as total_trades,
                SUM(CASE WHEN pnl > 0 THEN 1 ELSE 0 END) as winning_trades,
                SUM(pnl) as total_pnl,
                AVG(pnl_percentage) as avg_return,
                MAX(pnl_percentage) as best_return,
                MIN(pnl_percentage) as worst_return
            FROM trade_history 
            WHERE exit_date >= datetime('now', '-${days} days')
        `;
        const result = await this.query(sql);
        return result[0];
    }

    async getOpenPositionsValue() {
        const sql = `
            SELECT 
                COUNT(*) as active_positions,
                SUM(entry_price * quantity) as total_invested,
                AVG(entry_price) as avg_entry_price
            FROM active_trades 
            WHERE status = 'active'
        `;
        const result = await this.query(sql);
        return result[0];
    }

    close() {
        this.db.close();
    }
}

module.exports = Database;
