#!/bin/bash

# NEPSE Trader Pro Setup Script

echo "🤖 Setting up NEPSE Trader Pro..."

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js 16.0.0 or higher."
    echo "Visit: https://nodejs.org/"
    exit 1
fi

# Check Node.js version
NODE_VERSION=$(node -v | cut -d'v' -f2)
echo "✅ Node.js version: $NODE_VERSION"

# Check if npm is installed
if ! command -v npm &> /dev/null; then
    echo "❌ npm is not installed."
    exit 1
fi

# Install dependencies
echo "📦 Installing dependencies..."
npm install
if [ $? -ne 0 ]; then
    echo "❌ Failed to install dependencies."
    exit 1
fi

# Create necessary directories
echo "📁 Creating directories..."
mkdir -p logs
mkdir -p reports
mkdir -p data

# Setup database
echo "🗄️ Setting up database..."
npm run setup-db
if [ $? -ne 0 ]; then
    echo "❌ Database setup failed."
    exit 1
fi

# Check if .env file exists
if [ ! -f .env ]; then
    echo "⚠️ .env file not found. Creating from template..."
    cp .env.example .env
    echo "📝 Please edit .env file with your Discord configuration"
else
    echo "✅ .env file found"
fi

# Make scripts executable
chmod +x scripts/*.sh

echo "✅ NEPSE Trader Pro setup completed successfully!"
echo ""
echo "🚀 Next steps:"
echo "1. Ensure .env file contains your Discord bot token and channel ID"
echo "2. Run 'npm start' to start the bot"
echo "3. Or run 'npm run dev' for development mode"
echo ""
echo "📚 For detailed instructions, see README.md"
echo "📱 For Discord setup, see docs/DISCORD_SETUP.md"
