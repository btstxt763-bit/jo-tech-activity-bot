require("dotenv").config();
const {
  Client,
  GatewayIntentBits,
  ChannelType,
  PermissionsBitField,
  EmbedBuilder,
  SlashCommandBuilder,
  REST,
  Routes
} = require("discord.js");
const fs = require("fs");

/* ================= CLIENT ================= */
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates
  ]
});

/* ================= CONSTANTS ================= */
const DATA_FILE = "./data.json";
const VOICE_CATEGORY_NAME = "🎧 Private Voice Rooms";
const CREATE_ROOM_NAME = "➕ Create Room";
const BOT_CHANNEL_NAME = "bot";
const PRICE_CHANNEL_NAME = "prices";

const LEVEL_ROLES = [
  { level: 5, name: "Active", color: "#2ecc71" },
  { level: 10, name: "Pro", color: "#3498db" },
  { level: 20, name: "Elite", color: "#9b59b6" },
  { level: 30, name: "VIP", color: "#f1c40f" }
];

/* ================= DATABASE ================= */
let db = fs.existsSync(DATA_FILE)
  ? JSON.parse(fs.readFileSync(DATA_FILE))
  : {};

const lastMessage = {};
const voiceJoin = {};

function saveDB() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
}

function getUser(id) {
  if (!db[id]) {
    db[id] = {
      messages: 0,
      voiceMinutes: 0,
      coins: 0,
      points: 0,
      level: 1
    };
  }
  return db[id];
}

/* ================= READY ================= */
client.once("ready", async () => {
  console.log(`✅ Bot Ready: ${client.user.tag}`);
  const guild = await client.guilds.fetch(process.env.GUILD_ID);

  /* === Category الصوت === */
  let voiceCategory = guild.channels.cache.find(
    c => c.name === VOICE_CATEGORY_NAME && c.type === ChannelType.GuildCategory
  );
  if (!voiceCategory) {
    voiceCategory = await guild.channels.create({
      name: VOICE_CATEGORY_NAME,
      type: ChannelType.GuildCategory
    });
  }

  /* === Create Room === */
  let createRoom = guild.channels.cache.find(
    c => c.name === CREATE_ROOM_NAME && c.type === ChannelType.GuildVoice
  );
  if (!createRoom) {
    createRoom = await guild.channels.create({
      name: CREATE_ROOM_NAME,
      type: ChannelType.GuildVoice,
      parent: voiceCategory.id
    });
  }

  /* === رولات اللفل === */
  for (const r of LEVEL_ROLES) {
    if (!guild.roles.cache.find(role => role.name === r.name)) {
      await guild.roles.create({
        name: r.name,
        color: r.color
      });
    }
  }

  /* === روم bot === */
  let botChannel = guild.channels.cache.find(c => c.name === BOT_CHANNEL_NAME);
  if (!botChannel) {
    botChannel = await guild.channels.create({
      name: BOT_CHANNEL_NAME,
      type: ChannelType.GuildText,
      parent: voiceCategory.id,
      permissionOverwrites: [
        { id: guild.roles.everyone, deny: [PermissionsBitField.Flags.ViewChannel] },
        ...LEVEL_ROLES.map(r => {
          const role = guild.roles.cache.find(ro => ro.name === r.name);
          return role
            ? {
                id: role.id,
                allow: [
                  PermissionsBitField.Flags.ViewChannel,
                  PermissionsBitField.Flags.SendMessages,
                  PermissionsBitField.Flags.ReadMessageHistory
                ]
              }
            : null;
        }).filter(Boolean)
      ]
    });
  }

  /* === روم prices === */
  const priceChannel = guild.channels.cache.find(c => c.name === PRICE_CHANNEL_NAME);
  if (priceChannel) {
    const msgs = await priceChannel.messages.fetch({ limit: 5 });
    if (!msgs.find(m => m.author.id === client.user.id)) {
      const embed = new EmbedBuilder()
        .setColor("#f1c40f")
        .setTitle("💰 JO-TECH Services Prices")
        .setDescription(
          "🛠 **Computer Services**\n" +
          "• صيانة وتنظيف كمبيوتر — **25 JT Coin**\n" +
          "• تركيب / ترقية قطع — **40 JT Coin**\n\n" +
          "🤖 **Discord Services**\n" +
          "• إنشاء سيرفر احترافي — **150 JT Coin**\n" +
          "• بوت ديسكورد مخصص — **300 JT Coin**\n\n" +
          "⭐ **Extras**\n" +
          "• روم VIP مؤقت — **50 JT Coin**\n" +
          "• أولوية تكت — **30 JT Coin**"
        )
        .setFooter({ text: "الدفع يتم باستخدام JT Coin فقط" });
      await priceChannel.send({ embeds: [embed] });
    }
  }

  /* === /profile === */
  const commands = [
    new SlashCommandBuilder()
      .setName("profile")
      .setDescription("عرض بروفايلك في السيرفر")
  ].map(c => c.toJSON());

  const rest = new REST({ version: "10" }).setToken(process.env.TOKEN);
  await rest.put(
    Routes.applicationGuildCommands(client.user.id, process.env.GUILD_ID),
    { body: commands }
  );
});

/* ================= MESSAGE SYSTEM ================= */
client.on("messageCreate", (msg) => {
  if (msg.author.bot || !msg.guild || msg.content.length < 5) return;

  const now = Date.now();
  if (lastMessage[msg.author.id] && now - lastMessage[msg.author.id] < 3000) return;
  lastMessage[msg.author.id] = now;

  const user = getUser(msg.author.id);
  user.messages++;
  user.coins += 1;
  user.points += 1;
  user.level = Math.floor(user.points / 100) + 1;
  saveDB();
});

/* ================= VOICE SYSTEM ================= */
client.on("voiceStateUpdate", async (oldState, newState) => {
  const member = newState.member;
  const guild = newState.guild;
  const voiceCategory = guild.channels.cache.find(
    c => c.name === VOICE_CATEGORY_NAME
  );

  if (newState.channel && newState.channel.name === CREATE_ROOM_NAME) {
    await member.voice.setMute(true);

    const room = await guild.channels.create({
      name: `🎧 ${member.user.username}`,
      type: ChannelType.GuildVoice,
      parent: voiceCategory.id,
      permissionOverwrites: [
        { id: guild.roles.everyone, deny: [PermissionsBitField.Flags.Speak] },
        {
          id: member.id,
          allow: [
            PermissionsBitField.Flags.Speak,
            PermissionsBitField.Flags.ManageChannels,
            PermissionsBitField.Flags.MoveMembers
          ]
        }
      ]
    });

    await member.voice.setChannel(room);
    await member.voice.setMute(false);
    voiceJoin[member.id] = Date.now();
  }

  if (oldState.channel && !newState.channel) {
    const start = voiceJoin[member.id];
    if (start && oldState.channel.members.size > 1) {
      const mins = Math.floor((Date.now() - start) / 600000);
      if (mins >= 1) {
        const user = getUser(member.id);
        user.voiceMinutes += mins * 10;
        user.coins += mins * 2;
        user.points += mins * 2;
        user.level = Math.floor(user.points / 100) + 1;
        saveDB();
      }
    }
    delete voiceJoin[member.id];
  }

  if (
    oldState.channel &&
    oldState.channel.parentId === voiceCategory.id &&
    oldState.channel.members.size === 0 &&
    oldState.channel.name !== CREATE_ROOM_NAME
  ) {
    oldState.channel.delete().catch(() => {});
  }
});

/* ================= /PROFILE ================= */
client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "profile") return;

  const user = getUser(interaction.user.id);
  const embed = new EmbedBuilder()
    .setColor("#5865F2")
    .setAuthor({
      name: interaction.user.username,
      iconURL: interaction.user.displayAvatarURL()
    })
    .addFields(
      { name: "💬 Messages", value: `${user.messages}`, inline: true },
      { name: "🎧 Voice", value: `${user.voiceMinutes} min`, inline: true },
      { name: "🪙 JT Coin", value: `${user.coins}`, inline: true },
      { name: "🏆 Level", value: `${user.level}`, inline: true }
    )
    .setFooter({ text: "JO-TECH Services" });

  interaction.reply({ embeds: [embed], ephemeral: true });
});

client.login(process.env.TOKEN);