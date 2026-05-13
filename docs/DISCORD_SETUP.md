# Discord Server Setup Guide for NEPSE Trader Pro

## 🎯 Overview

NEPSE Trader Pro sends trading signals to a Discord server that **YOU need to create and configure**. The bot will send buy/sell signals, daily reports, and market analysis to your designated Discord channel.

## 📋 What You Need

1. **A Discord Account** (free)
2. **A Discord Server** (free to create)
3. **Bot Token** from Discord Developer Portal
4. **Channel ID** where you want signals

## 🚀 Step-by-Step Setup

### Step 1: Create Discord Server

1. Open Discord and go to **Server Settings**
2. Click **"Create Server"** if you don't have one
3. Choose a name (e.g., "NEPSE Trading", "My Trading Bot")
4. Create at least one **text channel** for signals (e.g., "#trading-signals")

### Step 2: Create Discord Application

1. Go to https://discord.com/developers/applications
2. Click **"New Application"**
3. Name it "NEPSE Trader Pro" or similar
4. Click **"Create"**

### Step 3: Create Bot

1. In your application, go to **"Bot"** tab
2. Click **"Add Bot"**
3. Confirm by clicking **"Yes, do it!"**
4. **IMPORTANT**: Copy the **Bot Token** (click "Reset Token" if needed)
   
   🔒 **Keep this token secret!** This goes in your `.env` file.

### Step 4: Configure Bot Permissions

1. Still in Bot settings, enable these **Privileged Gateway Intents**:
   - ✅ **MESSAGE CONTENT INTENT**
   - ✅ **SERVER MEMBERS INTENT** (if needed)

2. Under **"Bot Permissions"**, enable:
   - ✅ **Send Messages**
   - ✅ **Embed Links**
   - ✅ **Read Message History**
   - ✅ **Use External Emojis**

### Step 5: Invite Bot to Your Server

1. Go to **"OAuth2" → "URL Generator"**
2. Select these scopes:
   - ✅ **bot**
   - ✅ **applications.commands**

3. Under "Bot Permissions", select:
   - ✅ **Send Messages**
   - ✅ **Embed Links**
   - ✅ **Read Message History**

4. Copy the generated URL and paste it in your browser
5. Select your server and authorize the bot

### Step 6: Get Channel ID

1. In Discord, go to your server
2. Right-click on the channel where you want signals
3. Click **"Copy Channel ID"** (if you don't see this option, enable Developer Mode in Discord settings)
4. This ID goes in your `.env` file

## ⚙️ Environment Configuration

Create/edit your `.env` file:

```env
# Discord Configuration
DISCORD_BOT_TOKEN=your_bot_token_here
DISCORD_CHANNEL_ID=your_channel_id_here
```

## 🔍 How to Find Channel ID (Detailed)

### Enable Developer Mode:
1. **Desktop Discord**: User Settings → Advanced → Developer Mode
2. **Mobile Discord**: Settings → Behavior → Developer Mode

### Get Channel ID:
1. Go to your server
2. Right-click on the text channel
3. Select "Copy Channel ID"
4. Should look like: `1234567890123456789`

## 🧪 Test the Connection

After setup, test with:

```bash
npm start
```

The bot should send a startup message to your Discord channel like:
```
🤖 NEPSE Trader Pro - Online
🚀 Status: Online and Ready
📡 Channel: Connected to channel 1234567890123456789
```

## 📱 What You'll See in Discord

### Buy Signals:
```
🟢 BUY SIGNAL: NABIL
💰 Entry Price: Rs. 850.00
📊 Confidence: 85/100
🎯 Entry Logic: Bullish EMA + Optimal RSI + High Volume + High Priority Notice
```

### Sell Signals:
```
🔴 SELL SIGNAL: NABIL
💰 Exit Price: Rs. 877.50
📈 Return %: +3.24%
🎯 Exit Reason: TRAILING_STOP: Trailing stop triggered at 3.00% below peak
```

### Daily Reports:
```
📊 Daily Trading Report - NEPSE Trader Pro
💰 Active Positions: 3
💵 Total Invested: Rs. 25,500.00
📊 Win Rate (30d): 68.5%
```

## 🚨 Troubleshooting

### "Invalid Token" Error
- Check your DISCORD_BOT_TOKEN in .env file
- Make sure you copied the ENTIRE token
- Try resetting the token in Discord Developer Portal

### "Channel Not Found" Error
- Verify the channel ID is correct
- Make sure the bot is in the correct server
- Check if the channel still exists

### "Missing Permissions" Error
- Re-invite the bot with correct permissions
- Check bot permissions in server settings
- Ensure bot has "Send Messages" permission

### Bot Not Responding
- Check if the bot is online (should show green circle in server member list)
- Check the logs: `tail -f logs/discord-bot.log`
- Restart the bot: `npm start`

## 🛡️ Security Best Practices

1. **Never share your bot token** - it's like a password
2. **Keep the bot in a private server** - don't make it public
3. **Regularly rotate tokens** if you suspect compromise
4. **Limit bot permissions** to only what's needed

## 📊 Channel Organization Tips

Create separate channels for different types of signals:

```
📊 #trading-signals     (main signals)
📈 #daily-reports       (daily summaries)
📰 #market-analysis     (market sentiment)
🚨 #alerts              (error notifications)
💬 #discussion          (manual discussion)
```

## 🔧 Advanced Configuration

### Multiple Servers
You can modify the bot to send to multiple channels by updating the `.env`:

```env
DISCORD_BOT_TOKEN=your_token
DISCORD_CHANNEL_ID_MAIN=1234567890123456789
DISCORD_CHANNEL_ID_REPORTS=9876543210987654321
```

### Custom Embed Colors
Modify the colors in `integrations/discord-bot.js`:
```javascript
// Buy signal color
embed.setColor('#00ff00')  // Green
// Sell signal color  
embed.setColor('#ff0000')  // Red
```

## ✅ Verification Checklist

Before starting the bot, verify:

- [ ] Discord server created
- [ ] Bot application created
- [ ] Bot token copied to .env
- [ ] Bot invited to server
- [ ] Channel ID copied to .env
- [ ] Bot has correct permissions
- [ ] Developer mode enabled (for getting IDs)
- [ ] Test connection successful

## 🎉 Success!

Once everything is set up, NEPSE Trader Pro will automatically:
- Send real-time trading signals
- Provide daily performance reports
- Alert you to market opportunities
- Track your trading performance

Your Discord server is now the command center for your automated trading operations!

---

**Need Help?**
- Check the logs: `logs/discord-bot.log`
- Review Discord Developer Portal
- Join our support Discord (if available)
- Check the main README.md for more troubleshooting
