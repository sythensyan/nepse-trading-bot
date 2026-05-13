const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const DB_PATH = process.env.DATABASE_URL || './data/trading_bot.db';

// Ensure data directory exists
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
}

const db = new sqlite3.Database(DB_PATH);

// Create tables for NEPSE Trader Pro
const createTables = () => {
    return new Promise((resolve, reject) => {
        db.serialize(() => {
            // Stock prices table
            db.run(`
                CREATE TABLE IF NOT EXISTS stock_prices (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    symbol TEXT NOT NULL,
                    price REAL NOT NULL,
                    volume INTEGER NOT NULL,
                    high REAL NOT NULL,
                    low REAL NOT NULL,
                    open REAL NOT NULL,
                    close REAL NOT NULL,
                    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(symbol, timestamp)
                )
            `);

            // Official notices table
            db.run(`
                CREATE TABLE IF NOT EXISTS official_notices (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    content TEXT NOT NULL,
                    published_date DATETIME NOT NULL,
                    url TEXT,
                    sentiment_score REAL DEFAULT 0,
                    priority TEXT DEFAULT 'normal',
                    symbols_affected TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(title, published_date)
                )
            `);

            // Active trades table
            db.run(`
                CREATE TABLE IF NOT EXISTS active_trades (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    symbol TEXT NOT NULL,
                    entry_price REAL NOT NULL,
                    entry_date DATETIME NOT NULL,
                    quantity INTEGER NOT NULL,
                    current_high REAL NOT NULL,
                    trailing_stop_price REAL NOT NULL,
                    stop_loss_price REAL NOT NULL,
                    status TEXT DEFAULT 'active',
                    exit_reason TEXT,
                    confidence_score INTEGER,
                    entry_logic TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            `);

            // Trade history table
            db.run(`
                CREATE TABLE IF NOT EXISTS trade_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    symbol TEXT NOT NULL,
                    entry_price REAL NOT NULL,
                    exit_price REAL NOT NULL,
                    entry_date DATETIME NOT NULL,
                    exit_date DATETIME NOT NULL,
                    quantity INTEGER NOT NULL,
                    pnl REAL NOT NULL,
                    pnl_percentage REAL NOT NULL,
                    exit_reason TEXT NOT NULL,
                    confidence_score INTEGER,
                    entry_logic TEXT,
                    holding_days INTEGER NOT NULL,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            `);

            // Technical indicators cache table
            db.run(`
                CREATE TABLE IF NOT EXISTS technical_indicators (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    symbol TEXT NOT NULL,
                    indicator_type TEXT NOT NULL,
                    period INTEGER NOT NULL,
                    value REAL NOT NULL,
                    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(symbol, indicator_type, period, timestamp)
                )
            `);

            // Watchlist table
            db.run(`
                CREATE TABLE IF NOT EXISTS watchlist (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    symbol TEXT NOT NULL UNIQUE,
                    added_date DATETIME DEFAULT CURRENT_TIMESTAMP,
                    avg_volume_10d REAL DEFAULT 0,
                    last_updated DATETIME DEFAULT CURRENT_TIMESTAMP,
                    is_active BOOLEAN DEFAULT 1
                )
            `);

            // Bot logs table
            db.run(`
                CREATE TABLE IF NOT EXISTS bot_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    log_type TEXT NOT NULL,
                    message TEXT NOT NULL,
                    details TEXT,
                    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            `, (err) => {
                if (err) {
                    console.error('Error creating tables:', err);
                    reject(err);
                } else {
                    console.log('✅ NEPSE Trader Pro database tables created successfully');
                    resolve();
                }
            });
        });
    });
};

// Create indexes for better performance
const createIndexes = () => {
    return new Promise((resolve, reject) => {
        db.serialize(() => {
            db.run('CREATE INDEX IF NOT EXISTS idx_stock_prices_symbol_timestamp ON stock_prices(symbol, timestamp)');
            db.run('CREATE INDEX IF NOT EXISTS idx_official_notices_date ON official_notices(published_date)');
            db.run('CREATE INDEX IF NOT EXISTS idx_active_trades_symbol ON active_trades(symbol)');
            db.run('CREATE INDEX IF NOT EXISTS idx_active_trades_status ON active_trades(status)');
            db.run('CREATE INDEX IF NOT EXISTS idx_technical_indicators_symbol ON technical_indicators(symbol, timestamp)');
            db.run('CREATE INDEX IF NOT EXISTS idx_bot_logs_timestamp ON bot_logs(timestamp)', (err) => {
                if (err) {
                    console.error('Error creating indexes:', err);
                    reject(err);
                } else {
                    console.log('✅ Database indexes created successfully');
                    resolve();
                }
            });
        });
    });
};

// Main setup function
const setupDatabase = async () => {
    try {
        console.log('🔧 Setting up NEPSE Trader Pro database...');
        await createTables();
        await createIndexes();
        console.log('✅ NEPSE Trader Pro database setup completed successfully');
        db.close();
    } catch (error) {
        console.error('❌ Database setup failed:', error);
        db.close();
        process.exit(1);
    }
};

// Run setup if this file is executed directly
if (require.main === module) {
    setupDatabase();
}

module.exports = { setupDatabase, DB_PATH };
