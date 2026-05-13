require('dotenv').config();
const { Client, GatewayIntentBits, EmbedBuilder } = require('discord.js');

async function testDiscordConnection() {
    console.log('🧪 Testing Discord connection for NEPSE Trader Pro...');
    
    const token = process.env.DISCORD_BOT_TOKEN;
    const channelId = process.env.DISCORD_CHANNEL_ID;
    
    if (!token) {
        console.log('❌ DISCORD_BOT_TOKEN not found in .env file');
        return false;
    }
    
    if (!channelId) {
        console.log('❌ DISCORD_CHANNEL_ID not found in .env file');
        return false;
    }
    
    console.log(`✅ Token found: ${token.substring(0, 20)}...`);
    console.log(`✅ Channel ID: ${channelId}`);
    
    const client = new Client({
        intents: [
            GatewayIntentBits.Guilds,
            GatewayIntentBits.GuildMessages
        ]
    });
    
    return new Promise((resolve) => {
        client.once('ready', async () => {
            console.log(`✅ Bot logged in as ${client.user.tag}`);
            
            try {
                const channel = await client.channels.fetch(channelId);
                if (!channel) {
                    console.log('❌ Channel not found');
                    await client.destroy();
                    resolve(false);
                    return;
                }
                
                if (!channel.isTextBased()) {
                    console.log('❌ Channel is not text-based');
                    await client.destroy();
                    resolve(false);
                    return;
                }
                
                console.log(`✅ Found channel: #${channel.name}`);
                
                // Create test embed
                const embed = new EmbedBuilder()
                    .setTitle('🤖 NEPSE Trader Pro - Connection Test')
                    .setColor('#00ff00')
                    .setDescription('Discord bot connection test successful!')
                    .addFields(
                        { name: '🚀 Status', value: 'Online and Ready', inline: true },
                        { name: '📡 Channel', value: `#${channel.name}`, inline: true },
                        { name: '📅 Test Time', value: new Date().toLocaleString(), inline: true }
                    )
                    .setTimestamp();
                
                const message = await channel.send({ embeds: [embed] });
                console.log('✅ Test message sent successfully!');
                console.log(`📱 Message ID: ${message.id}`);
                
                await client.destroy();
                resolve(true);
                
            } catch (error) {
                console.log(`❌ Error sending message: ${error.message}`);
                await client.destroy();
                resolve(false);
            }
        });
        
        client.on('error', (error) => {
            console.log(`❌ Discord error: ${error.message}`);
            resolve(false);
        });
        
        client.login(token).catch((error) => {
            console.log(`❌ Login failed: ${error.message}`);
            resolve(false);
        });
        
        // Timeout after 30 seconds
        setTimeout(() => {
            console.log('❌ Connection test timed out');
            if (client.isReady()) {
                client.destroy();
            }
            resolve(false);
        }, 30000);
    });
}

// Run the test
testDiscordConnection().then((success) => {
    if (success) {
        console.log('🎉 Discord connection test PASSED!');
        console.log('✅ NEPSE Trader Pro is ready to start');
        console.log('');
        console.log('🚀 To start the bot, run: npm start');
    } else {
        console.log('❌ Discord connection test FAILED!');
        console.log('');
        console.log('🔧 Troubleshooting steps:');
        console.log('1. Check if bot token is correct');
        console.log('2. Make sure bot is invited to your server');
        console.log('3. Verify channel ID is correct');
        console.log('4. Check if bot has "Send Messages" permission');
        console.log('');
        console.log('📚 See docs/DISCORD_SETUP.md for detailed instructions');
    }
    
    process.exit(success ? 0 : 1);
});
