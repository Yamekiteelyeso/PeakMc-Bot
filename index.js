require('dotenv').config();

const { 
  Client, 
  GatewayIntentBits, 
  EmbedBuilder, 
  ActionRowBuilder, 
  ButtonBuilder, 
  ButtonStyle, 
  PermissionFlagsBits, 
  ChannelType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  AttachmentBuilder,
  SlashCommandBuilder,
  REST,
  Routes
} = require('discord.js');
const express = require('express');
const fs = require('fs');
const path = require('path');

// Configuración persistente: se guarda en config.json junto al bot.
const CONFIG_FILE = path.join(__dirname, 'config.json');
let config = {};
try {
  if (fs.existsSync(CONFIG_FILE)) config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
} catch (e) {
  console.error('No se pudo leer config.json:', e);
  config = {};
}

function guardarConfig() {
  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
    return true;
  } catch (error) {
    console.error('No se pudo guardar config.json:', error);
    return false;
  }
}

// --- ARCHIVO Y FUNCIONES PARA REGISTRO DE TOP STAFF Y CALIFICACIONES ---
const STATS_FILE = path.join(__dirname, 'ticketStats.json');

function cargarEstadisticas() {
  if (!fs.existsSync(STATS_FILE)) {
    try {
      fs.writeFileSync(STATS_FILE, JSON.stringify({}), 'utf-8');
    } catch (e) {
      console.error('Error al crear ticketStats.json:', e);
    }
    return {};
  }
  try {
    const data = fs.readFileSync(STATS_FILE, 'utf-8');
    return JSON.parse(data);
  } catch (err) {
    console.error('Error al leer ticketStats.json:', err);
    return {};
  }
}

function guardarEstadisticas(stats) {
  try {
    fs.writeFileSync(STATS_FILE, JSON.stringify(stats, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error al guardar ticketStats.json:', err);
  }
}

function sumarTicketCerrado(userId) {
  if (!userId) return;
  const stats = cargarEstadisticas();
  if (!stats[userId]) {
    stats[userId] = { tickets: 0, ratings: [] };
  }
  if (typeof stats[userId] === 'number') {
    stats[userId] = { tickets: stats[userId], ratings: [] };
  }
  stats[userId].tickets += 1;
  guardarEstadisticas(stats);
}

function agregarCalificacion(staffId, rating) {
  if (!staffId) return;
  const stats = cargarEstadisticas();
  if (!stats[staffId]) {
    stats[staffId] = { tickets: 0, ratings: [] };
  }
  if (typeof stats[staffId] === 'number') {
    stats[staffId] = { tickets: stats[staffId], ratings: [] };
  }
  stats[staffId].ratings.push(rating);
  guardarEstadisticas(stats);
}

// --- CONFIGURACIÓN DE APARIENCIA Y EMOJIS ---
const BOT_AVATAR_URL = "https://cdn.discordapp.com/embed/avatars/0.png";

const EMOJI_TICKET_HEADER = '<:emoji_11:1539597339746893975>';
const EMOJI_SOPORTE_TEXT = '<:soporte:1539584375384047636>';
const EMOJI_DUDAS_TEXT = '<:dudas:1539584438063865856>';
const EMOJI_REPORTE_TEXT = '<:reporte:1539584466685796375>';
const EMOJI_TIENDA_TEXT = '<:tienda:1539584484033429536>';
const EMOJI_MEDIA_TEXT = '<:media:1539584515729788950>';
const EMOJI_POSTULACIONES_TEXT = '<:postulaciones:1539584543386763266>';

const EMOJI_SOPORTE_ID = '1539584375384047636';
const EMOJI_DUDAS_ID = '1539584438063865856';
const EMOJI_REPORTE_ID = '1539584466685796375';
const EMOJI_TIENDA_ID = '1539584484033429536';
const EMOJI_MEDIA_ID = '1539584515729788950';
const EMOJI_POSTULACIONES_ID = '1539584543386763266';

const EMOJI_SALUDO = '<:saludo:1539592517677351083>';
const EMOJI_PELIGRO = '<:peligro:1539592609658572850>';
const EMOJI_FIESTA = '<:fiesta:1539590495662112798>';
const EMOJI_BOOST = '<:boost:1539594819796471918>';

const CANAL_EMOJIS = {
  'soporte': '🔧',
  'dudas': '❓',
  'reporte': '🚨',
  'tienda': '🛒',
  'media': '🎥',
  'postulaciones': '📝'
};

const COLOR_PEAKMC = '#E53935';

// --- 1. PREVENCIÓN ANTI-CRASH GLOBAL EXTENDIDA ---
process.on('unhandledRejection', (reason, promise) => {
  console.error('⚠️ [ANTI-CRASH] Unhandled Rejection:', reason);
});

process.on('uncaughtException', (err, origin) => {
  console.error('⚠️ [ANTI-CRASH] Uncaught Exception:', err);
});

process.on('uncaughtExceptionMonitor', (err, origin) => {
  console.error('⚠️ [ANTI-CRASH] Exception Monitor:', err);
});

// --- 2. SERVIDOR KEEP-ALIVE (24/7) ---
const app = express();
const PORT = process.env.PORT || 3000;

app.get('/', (req, res) => res.status(200).send('PeakMc Bot está en línea.'));
if (process.env.PORT) {
  app.listen(PORT, () => console.log(`Servidor HTTP listo en el puerto ${PORT}`));
}

// --- 3. INICIALIZACIÓN DEL BOT ---
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

const embedSlashCommand = new SlashCommandBuilder()
  .setName('embed')
  .setDescription('Crea y envía un embed personalizado (Solo Administradores)')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addStringOption(option =>
    option.setName('descripcion')
      .setDescription('Contenido / Descripción dentro del embed (soporta \\n para saltos de línea)')
      .setRequired(false))
  .addStringOption(option =>
    option.setName('titulo')
      .setDescription('Título del embed')
      .setRequired(false))
  .addStringOption(option =>
    option.setName('mensaje')
      .setDescription('Texto normal fuera del embed (p. ej. @everyone, @here o anuncios)')
      .setRequired(false))
  .addStringOption(option =>
    option.setName('color')
      .setDescription('Selecciona un color predeterminado para el embed')
      .setRequired(false)
      .addChoices(
        { name: '🔴 Rojo PeakMc (#E53935)', value: '#E53935' },
        { name: '🔴 Rojo (#B71C1C)', value: '#B71C1C' },
        { name: '🔴 Rojo medio (#C62828)', value: '#C62828' },
        { name: '🟡 Amarillo (#FFFF00)', value: '#FFFF00' },
        { name: '🟠 Naranja (#FFA500)', value: '#FFA500' },
        { name: '💖 Rosa (#FF69B4)', value: '#FF69B4' },
        { name: '🏆 Dorado (#FFD700)', value: '#FFD700' },
        { name: '⚫ Negro (#010101)', value: '#010101' },
        { name: '⚪ Blanco (#FFFFFF)', value: '#FFFFFF' }
      ))
  .addAttachmentOption(option =>
    option.setName('imagen')
      .setDescription('Adjunta la foto o banner directamente desde tu dispositivo')
      .setRequired(false));


const setupBienvenidasCommand = new SlashCommandBuilder()
  .setName('setup-bienvenidas')
  .setDescription('Configura el canal donde se enviarán las bienvenidas.')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addChannelOption(option => option.setName('canal').setDescription('Canal de bienvenida').addChannelTypes(ChannelType.GuildText).setRequired(true))
  .addChannelOption(option => option.setName('reglas').setDescription('Canal de reglas que aparecerá en la bienvenida').addChannelTypes(ChannelType.GuildText).setRequired(false))
  .addChannelOption(option => option.setName('social').setDescription('Canal social que aparecerá en la bienvenida').addChannelTypes(ChannelType.GuildText).setRequired(false));

const setupBoostsCommand = new SlashCommandBuilder()
  .setName('setup-boosts')
  .setDescription('Configura el canal donde se anunciarán los Boosts.')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addChannelOption(option => option.setName('canal').setDescription('Canal de anuncios de Boost').addChannelTypes(ChannelType.GuildText).setRequired(true))
  .addChannelOption(option => option.setName('recompensas').setDescription('Canal donde se reclaman las recompensas').addChannelTypes(ChannelType.GuildText).setRequired(false));

const setupTicketsCommand = new SlashCommandBuilder()
  .setName('setup-tickets')
  .setDescription('Configura y publica el panel de tickets de PeakMc.')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addChannelOption(option => option.setName('canal').setDescription('Canal donde se publicará el panel').addChannelTypes(ChannelType.GuildText).setRequired(true))
  .addChannelOption(option => option.setName('soporte').setDescription('Categoría de canales para Soporte').addChannelTypes(ChannelType.GuildCategory).setRequired(false))
  .addChannelOption(option => option.setName('dudas').setDescription('Categoría de canales para Dudas').addChannelTypes(ChannelType.GuildCategory).setRequired(false))
  .addChannelOption(option => option.setName('reporte').setDescription('Categoría de canales para Reportes').addChannelTypes(ChannelType.GuildCategory).setRequired(false))
  .addChannelOption(option => option.setName('tienda').setDescription('Categoría de canales para Tienda').addChannelTypes(ChannelType.GuildCategory).setRequired(false))
  .addChannelOption(option => option.setName('media').setDescription('Categoría de canales para Media').addChannelTypes(ChannelType.GuildCategory).setRequired(false))
  .addChannelOption(option => option.setName('postulaciones').setDescription('Categoría de canales para Postulaciones').addChannelTypes(ChannelType.GuildCategory).setRequired(false))
  .addRoleOption(option => option.setName('staff').setDescription('Rol que podrá ver y atender los tickets').setRequired(false));


const setupTicketLogsCommand = new SlashCommandBuilder()
  .setName('setup-ticketlogs')
  .setDescription('Configura el canal donde se enviarán los registros y transcripciones de tickets.')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addChannelOption(option => option.setName('canal').setDescription('Canal para logs y transcripciones').addChannelTypes(ChannelType.GuildText).setRequired(true));

const slashCommands = [
  embedSlashCommand,
  setupBienvenidasCommand,
  setupBoostsCommand,
  setupTicketsCommand,
  setupTicketLogsCommand
];

async function publicarPanelTickets(channel) {
  const ticketDescription =
    `# - ${EMOJI_TICKET_HEADER} \`|\` Tickets PeakMc\n\n` +
    `Bienvenido a los tickets de **PeakMc**\n\n` +
    `Opciones:\n` +
    `• Soporte: ${EMOJI_SOPORTE_TEXT}\n` +
    `• Dudas: ${EMOJI_DUDAS_TEXT}\n` +
    `• Reporte: ${EMOJI_REPORTE_TEXT}\n` +
    `• Tienda: ${EMOJI_TIENDA_TEXT}\n` +
    `• Media: ${EMOJI_MEDIA_TEXT}\n` +
    `• Postulaciones: ${EMOJI_POSTULACIONES_TEXT}\n\n` +
    `# - ${EMOJI_PELIGRO} Recuerda que abrir ticket sin razón conlleva una sanción`;

  const embed = new EmbedBuilder()
    .setDescription(ticketDescription)
    .setColor(COLOR_PEAKMC)
    .setImage(channel.guild.iconURL({ extension: 'png' }) || BOT_AVATAR_URL);

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId('select_ticket_type')
    .setPlaceholder('Elige la categoría de tu consulta...')
    .addOptions(
      new StringSelectMenuOptionBuilder().setLabel('Soporte').setDescription('Problemas técnicos o errores.').setValue('Soporte').setEmoji(EMOJI_SOPORTE_ID),
      new StringSelectMenuOptionBuilder().setLabel('Dudas').setDescription('Preguntas generales sobre el servidor.').setValue('Dudas').setEmoji(EMOJI_DUDAS_ID),
      new StringSelectMenuOptionBuilder().setLabel('Reporte').setDescription('Reportar jugadores o usuarios.').setValue('Reporte').setEmoji(EMOJI_REPORTE_ID),
      new StringSelectMenuOptionBuilder().setLabel('Tienda').setDescription('Consultas sobre rangos, pagos o compras.').setValue('Tienda').setEmoji(EMOJI_TIENDA_ID),
      new StringSelectMenuOptionBuilder().setLabel('Media').setDescription('Solicitudes de rango Media/Creador de contenido.').setValue('Media').setEmoji(EMOJI_MEDIA_ID),
      new StringSelectMenuOptionBuilder().setLabel('Postulaciones').setDescription('Postulaciones para el equipo de Staff.').setValue('Postulaciones').setEmoji(EMOJI_POSTULACIONES_ID)
    );

  await channel.send({
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(selectMenu)]
  });
}

client.once('ready', async () => {
  console.log(`✅ ${client.user.tag} conectado y listo.`);
  client.user.setActivity('PeakMc | 24/7 Online', { type: 0 });

  if (process.env.DISCORD_TOKEN) {
    try {
      const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
      await rest.put(
        Routes.applicationCommands(client.user.id),
        { body: slashCommands.map(command => command.toJSON()) }
      );
      console.log('✅ Comandos /embed y /setup registrados globalmente.');
    } catch (error) {
      console.error('❌ Error registrando Slash Commands:', error);
    }
  }
});

// --- HELPERS ---
function crearEmbedBienvenida(member) {
  const icon = member.guild?.iconURL({ extension: 'png' }) || BOT_AVATAR_URL;
  const description = 
    `# - ${EMOJI_SALUDO} \`|\` Bienvenido a PeakMc (${member})\n` +
    `¡Esperamos que te la pases bien en este servidor y hagas amigos y nos apoyes a este proyecto!\n\n` +
    `# - ${EMOJI_PELIGRO} \`|\` Recuerda:\n` +
    `> Leer las reglas - ${config.rulesChannelId ? `<#${config.rulesChannelId}>` : 'canal de reglas'}\n` +
    `> Socializar - ${config.socialChannelId ? `<#${config.socialChannelId}>` : 'canal social'}\n` +
    `> ¡Divertirte!\n\n` +
    `# - ${EMOJI_FIESTA} \`|\` ¡Pasatela bien!`;

  return new EmbedBuilder()
    .setDescription(description)
    .setColor(COLOR_PEAKMC)
    .setImage(icon)
    .setTimestamp();
}

function crearEmbedBoost(member) {
  return new EmbedBuilder()
    .setDescription(`# ${EMOJI_BOOST} ¡Nuevo boost en el servidor!\n\nMuchas gracias ${member} por boostear el servidor, reclama tus recompensas en ${config.boostRewardsChannelId ? `<#${config.boostRewardsChannelId}>` : 'el canal de recompensas'}`)
    .setColor(COLOR_PEAKMC)
    .setThumbnail(member.user.displayAvatarURL({ dynamic: true }))
    .setTimestamp();
}

// --- EVENTOS DE USUARIO ---
client.on('guildMemberAdd', async (member) => {
  try {
    if (!config.welcomeChannelId) return;
    const channel = member.guild.channels.cache.get(config.welcomeChannelId);
    if (!channel) return;
    const embed = crearEmbedBienvenida(member);
    await channel.send({ content: `${member}`, embeds: [embed] }).catch(() => {});
  } catch (error) {
    console.error('Error en bienvenida:', error);
  }
});

client.on('guildMemberUpdate', async (oldMember, newMember) => {
  try {
    if (!config.boostChannelId) return;
    if (!oldMember.premiumSince && newMember.premiumSince) {
      const channel = newMember.guild.channels.cache.get(config.boostChannelId);
      if (!channel) return;
      const embed = crearEmbedBoost(newMember);
      await channel.send({ content: `${newMember}`, embeds: [embed] }).catch(() => {});
    }
  } catch (error) {
    console.error('Error en boost:', error);
  }
});

// --- COMANDOS DE MENSAJE ---
client.on('messageCreate', async (message) => {
  try {
    if (message.author.bot || !message.guild) return;
    const prefix = config.prefix || '!';

    if (!message.content.startsWith(prefix)) return;

    const args = message.content.slice(prefix.length).trim().split(/ +/);
    const command = args.shift().toLowerCase();

    if (command === 'setup-tickets') {
      if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) {
        return message.reply('❌ Solo administradores pueden usar este comando.').catch(() => {});
      }

      await message.delete().catch(() => {});

      const ticketDescription = 
        `# - ${EMOJI_TICKET_HEADER} \`|\` Tickets PeakMc\n\n` +
        `Bienvenido a los tickets de **PeakMc**\n\n` +
        `Opciones:\n` +
        `• Soporte: ${EMOJI_SOPORTE_TEXT}\n` +
        `• Dudas: ${EMOJI_DUDAS_TEXT}\n` +
        `• Reporte: ${EMOJI_REPORTE_TEXT}\n` +
        `• Tienda: ${EMOJI_TIENDA_TEXT}\n` +
        `• Media: ${EMOJI_MEDIA_TEXT}\n` +
        `• Postulaciones: ${EMOJI_POSTULACIONES_TEXT}\n\n` +
        `# - ${EMOJI_PELIGRO} Recuerda que abrir ticket sin razón conlleva una sancion`;

      const embed = new EmbedBuilder()
        .setDescription(ticketDescription)
        .setColor(COLOR_PEAKMC)
        .setImage(message.guild.iconURL({ extension: 'png' }) || BOT_AVATAR_URL);

      const selectMenu = new StringSelectMenuBuilder()
        .setCustomId('select_ticket_type')
        .setPlaceholder('Elige la categoría de tu consulta...')
        .addOptions(
          new StringSelectMenuOptionBuilder().setLabel('Soporte').setDescription('Problemas técnicos o errores.').setValue('Soporte').setEmoji(EMOJI_SOPORTE_ID),
          new StringSelectMenuOptionBuilder().setLabel('Dudas').setDescription('Preguntas generales sobre el servidor.').setValue('Dudas').setEmoji(EMOJI_DUDAS_ID),
          new StringSelectMenuOptionBuilder().setLabel('Reporte').setDescription('Reportar jugadores o usuarios.').setValue('Reporte').setEmoji(EMOJI_REPORTE_ID),
          new StringSelectMenuOptionBuilder().setLabel('Tienda').setDescription('Consultas sobre rangos, pagos o compras.').setValue('Tienda').setEmoji(EMOJI_TIENDA_ID),
          new StringSelectMenuOptionBuilder().setLabel('Media').setDescription('Solicitudes de rango Media/Creador de contenido.').setValue('Media').setEmoji(EMOJI_MEDIA_ID),
          new StringSelectMenuOptionBuilder().setLabel('Postulaciones').setDescription('Postulaciones para el equipo de Staff.').setValue('Postulaciones').setEmoji(EMOJI_POSTULACIONES_ID)
        );

      const row = new ActionRowBuilder().addComponents(selectMenu);
      await message.channel.send({ embeds: [embed], components: [row] }).catch(() => {});
      return;
    }

    if (command === 'topstaff' || command === 'top-staff') {
      if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) {
        return message.reply('❌ No tienes permisos para consultar las estadísticas del equipo de staff.').catch(() => {});
      }

      const stats = cargarEstadisticas();
      const entries = Object.entries(stats).map(([id, data]) => {
        const ticketCount = typeof data === 'number' ? data : (data.tickets || 0);
        const ratingsArr = (data.ratings || []);
        const avg = ratingsArr.length > 0 
          ? (ratingsArr.reduce((a, b) => a + b, 0) / ratingsArr.length).toFixed(1) 
          : 'N/A';
        return { id, tickets: ticketCount, avg };
      });

      const sortedStaff = entries.sort((a, b) => b.tickets - a.tickets).slice(0, 10);

      if (sortedStaff.length === 0) {
        return message.reply('📌 Todavía no hay tickets registrados.').catch(() => {});
      }

      let description = '';
      const medallas = ['🥇', '🥈', '🥉'];

      sortedStaff.forEach((item, index) => {
        const icon = medallas[index] || `**${index + 1}.**`;
        const ratingText = item.avg !== 'N/A' ? ` ⭐ **${item.avg}**` : '';
        description += `${icon} <@${item.id}> \`—\` **${item.tickets}** ticket${item.tickets === 1 ? '' : 's'}${ratingText}\n`;
      });

      const embedTop = new EmbedBuilder()
        .setTitle('🏆 Top Staff - Rendimiento y Atenciones')
        .setDescription(description)
        .setColor(COLOR_PEAKMC)
        .setFooter({ text: 'PeakMc • Panel Administrativo', iconURL: message.guild.iconURL() || BOT_AVATAR_URL })
        .setTimestamp();

      await message.channel.send({ embeds: [embedTop] }).catch(() => {});
      return;
    }

    if (command === 'bienvenida') {
      if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) return;
      const embed = crearEmbedBienvenida(message.author);
      await message.channel.send({ content: `${message.author}`, embeds: [embed] }).catch(() => {});
      return;
    }

    if (command === 'boost') {
      if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) return;
      const embed = crearEmbedBoost(message.member);
      await message.channel.send({ content: `${message.author}`, embeds: [embed] }).catch(() => {});
      return;
    }

  } catch (error) {
    console.error('❌ Error en comando:', error);
  }
});

// --- INTERACCIONES ---
client.on('interactionCreate', async (interaction) => {
  try {
    // CONFIGURACIÓN DESDE SLASH COMMANDS
    if (interaction.isChatInputCommand() && interaction.commandName === 'setup-bienvenidas') {
      const channel = interaction.options.getChannel('canal', true);
      config.welcomeChannelId = channel.id;
      const rulesChannel = interaction.options.getChannel('reglas');
      const socialChannel = interaction.options.getChannel('social');
      if (rulesChannel) config.rulesChannelId = rulesChannel.id;
      if (socialChannel) config.socialChannelId = socialChannel.id;
      if (!guardarConfig()) {
        return interaction.reply({ content: 'No se pudo guardar la configuración. Revisa los permisos de escritura del alojamiento.', ephemeral: true });
      }
      return interaction.reply({ content: `Canal de bienvenidas configurado: ${channel}\nLa configuración quedó guardada en config.json.`, ephemeral: true });
    }

    if (interaction.isChatInputCommand() && interaction.commandName === 'setup-boosts') {
      const channel = interaction.options.getChannel('canal', true);
      config.boostChannelId = channel.id;
      const rewardsChannel = interaction.options.getChannel('recompensas');
      if (rewardsChannel) config.boostRewardsChannelId = rewardsChannel.id;
      if (!guardarConfig()) {
        return interaction.reply({ content: 'No se pudo guardar la configuración. Revisa los permisos de escritura del alojamiento.', ephemeral: true });
      }
      return interaction.reply({ content: `Canal de anuncios de Boost configurado: ${channel}\nLa configuración quedó guardada en config.json.`, ephemeral: true });
    }


    if (interaction.isChatInputCommand() && interaction.commandName === 'setup-ticketlogs') {
      const channel = interaction.options.getChannel('canal', true);
      config.ticketLogsChannelId = channel.id;
      if (!guardarConfig()) {
        return interaction.reply({ content: 'No se pudo guardar la configuración. Revisa los permisos de escritura del alojamiento.', ephemeral: true });
      }
      return interaction.reply({ content: 'Canal de logs y transcripciones configurado: ' + channel + '. La configuración quedó guardada en config.json.', ephemeral: true });
    }

    if (interaction.isChatInputCommand() && interaction.commandName === 'setup-tickets') {
      const panelChannel = interaction.options.getChannel('canal', true);
      const categoryOptions = ['soporte', 'dudas', 'reporte', 'tienda', 'media', 'postulaciones'];
      config.categoryIds = config.categoryIds || {};
      for (const key of categoryOptions) {
        const selected = interaction.options.getChannel(key);
        if (selected) config.categoryIds[key.charAt(0).toUpperCase() + key.slice(1)] = selected.id;
      }
      const staffRole = interaction.options.getRole('staff');
      if (staffRole) config.staffRoleId = staffRole.id;
      config.ticketPanelChannelId = panelChannel.id;
      if (!guardarConfig()) {
        return interaction.reply({ content: 'No se pudo guardar la configuración. Revisa los permisos de escritura del alojamiento.', ephemeral: true });
      }
      try {
        await publicarPanelTickets(panelChannel);
        return interaction.reply({ content: `Panel de tickets publicado en ${panelChannel}. La configuración quedó guardada en config.json.`, ephemeral: true });
      } catch (error) {
        console.error('Error publicando panel de tickets:', error);
        return interaction.reply({ content: 'La configuración se guardó, pero no pude publicar el panel. Revisa mis permisos para ver y enviar mensajes en ese canal.', ephemeral: true });
      }
    }

    // 1. SLASH COMMAND EMBED
    if (interaction.isChatInputCommand() && interaction.commandName === 'embed') {
      if (!interaction.member.permissions.has(PermissionFlagsBits.Administrator)) {
        return interaction.reply({ content: '❌ Solo los administradores pueden usar este comando.', ephemeral: true }).catch(() => {});
      }

      await interaction.deferReply({ ephemeral: true }).catch(() => {});

      const titulo = interaction.options.getString('titulo');
      const descripcionRaw = interaction.options.getString('descripcion');
      const mensajeTexto = interaction.options.getString('mensaje');
      const colorInput = interaction.options.getString('color') || COLOR_PEAKMC;
      const imagenAttachment = interaction.options.getAttachment('imagen');

      if (!titulo && !descripcionRaw && !imagenAttachment) {
        return interaction.editReply({ content: '❌ Debes incluir al menos un **título**, una **descripción** o adjuntar una **imagen**.' }).catch(() => {});
      }

      const embed = new EmbedBuilder().setColor(colorInput);
      if (titulo) embed.setTitle(titulo);
      if (descripcionRaw) embed.setDescription(descripcionRaw.replace(/\\n/g, '\n'));
      if (imagenAttachment) embed.setImage(imagenAttachment.url);

      const payload = { embeds: [embed] };
      if (mensajeTexto) payload.content = mensajeTexto.replace(/\\n/g, '\n');

      await interaction.channel.send(payload).catch(() => {});
      return interaction.editReply({ content: `✅ Embed enviado con éxito en este canal.` }).catch(() => {});
    }

    // 2. DESPLEGABLE APERTURA TICKET
    if (interaction.isStringSelectMenu() && interaction.customId === 'select_ticket_type') {
      const selectedCategory = interaction.values[0];
      const usernameClean = interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g, '');
      const existingChannel = interaction.guild.channels.cache.find(c => c.name.endsWith(`-${usernameClean}`));

      if (existingChannel) {
        return interaction.reply({ content: `❌ Ya tienes un ticket abierto en ${existingChannel}`, ephemeral: true }).catch(() => {});
      }

      const modal = new ModalBuilder()
        .setCustomId(`ticket_modal_${selectedCategory}`)
        .setTitle(`Ticket: ${selectedCategory}`);

      const nicknameInput = new TextInputBuilder()
        .setCustomId('ticket_nickname')
        .setLabel('Nickname (In-Game / Discord):')
        .setStyle(TextInputStyle.Short)
        .setPlaceholder('Ej: ScrapPlayer')
        .setRequired(true);

      const reasonInput = new TextInputBuilder()
        .setCustomId('ticket_reason')
        .setLabel('Motivo del ticket:')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('Explica detalladamente en qué te podemos ayudar...')
        .setRequired(true);

      modal.addComponents(
        new ActionRowBuilder().addComponents(nicknameInput),
        new ActionRowBuilder().addComponents(reasonInput)
      );

      await interaction.showModal(modal).catch(() => {});
      return;
    }

    // 3. ENVÍO DE FORMULARIO MODAL
    if (interaction.isModalSubmit() && interaction.customId.startsWith('ticket_modal_')) {
      await interaction.deferReply({ ephemeral: true }).catch(() => {});

      const category = interaction.customId.replace('ticket_modal_', '');
      const nickname = interaction.fields.getTextInputValue('ticket_nickname');
      const reason = interaction.fields.getTextInputValue('ticket_reason');
      const usernameClean = interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g, '');
      const categoryClean = category.toLowerCase();

      const categoryEmoji = CANAL_EMOJIS[categoryClean] || '📌';
      const channelName = `${categoryEmoji}│${categoryClean}-${usernameClean}`;
      const parentCategoryId = (config.categoryIds && config.categoryIds[category]) ? config.categoryIds[category] : null;

      const ticketChannel = await interaction.guild.channels.create({
        name: channelName,
        type: ChannelType.GuildText,
        parent: parentCategoryId || null,
        topic: 'peakmc-ticket;owner=' + interaction.user.id + ';category=' + category,
        permissionOverwrites: [
          { id: interaction.guild.id, deny: [PermissionFlagsBits.ViewChannel] },
          { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.ReadMessageHistory] },
          ...(config.staffRoleId ? [{ id: config.staffRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] }] : [])
        ]
      }).catch(err => {
        console.error('Error al crear canal:', err);
        return null;
      });

      if (!ticketChannel) {
        return interaction.editReply({ content: '❌ Hubo un fallo al crear el canal del ticket. Revisa mis permisos.' }).catch(() => {});
      }

      const welcomeEmbed = new EmbedBuilder()
        .setTitle(`👋 Bienvenido al Ticket | ${category}`)
        .setDescription(`Hola ${interaction.user}, gracias por contactar al equipo de **PeakMc**.\n\n` +
                        `📋 **Información del Formulario:**\n` +
                        `• **Categoría:** ${category}\n` +
                        `• **Nickname:** ${nickname}\n` +
                        `• **Motivo:** ${reason}`)
        .setColor(COLOR_PEAKMC)
        .setTimestamp();

      const claimButton = new ButtonBuilder().setCustomId('claim_ticket').setLabel('Reclamar Ticket').setEmoji('📌').setStyle(ButtonStyle.Success);
      const closeButton = new ButtonBuilder().setCustomId('request_close_ticket').setLabel('Cerrar Ticket').setEmoji('🔒').setStyle(ButtonStyle.Danger);

      const row = new ActionRowBuilder().addComponents(claimButton, closeButton);

      await ticketChannel.send({
        content: config.staffRoleId ? `${interaction.user} <@&${config.staffRoleId}>` : `${interaction.user}`,
        embeds: [welcomeEmbed],
        components: [row]
      }).catch(() => {});

      await interaction.editReply({ content: `✅ Ticket creado en ${ticketChannel}` }).catch(() => {});
      return;
    }

    // 4. BOTÓN RECLAMAR TICKET
    if (interaction.isButton() && interaction.customId === 'claim_ticket') {
      if (!interaction.member.permissions.has(PermissionFlagsBits.ManageMessages)) {
        return interaction.reply({ content: '❌ Solo el staff puede reclamar este ticket.', ephemeral: true }).catch(() => {});
      }

      const claimEmbed = new EmbedBuilder()
        .setDescription(`📌 Este ticket ha sido reclamado por ${interaction.user}.`)
        .setColor(COLOR_PEAKMC);

      const updatedRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`claimed_by_${interaction.user.id}`).setLabel(`Reclamado por ${interaction.user.username}`).setEmoji('✅').setStyle(ButtonStyle.Secondary).setDisabled(true),
        new ButtonBuilder().setCustomId('request_close_ticket').setLabel('Cerrar Ticket').setEmoji('🔒').setStyle(ButtonStyle.Danger)
      );

      const topicParts = (interaction.channel.topic || '').split(';').filter(part => !part.startsWith('claimed='));
      topicParts.push('claimed=' + interaction.user.id);
      await interaction.channel.setTopic(topicParts.join(';').slice(0, 1024)).catch(() => {});
      await interaction.update({ components: [updatedRow] }).catch(() => {});
      await interaction.channel.send({ embeds: [claimEmbed] }).catch(() => {});
      return;
    }

    // 5. SOLICITUD CIERRE
    if (interaction.isButton() && interaction.customId === 'request_close_ticket') {
      if (!interaction.member.permissions.has(PermissionFlagsBits.ManageMessages) && 
          !interaction.member.permissions.has(PermissionFlagsBits.Administrator)) {
        return interaction.reply({ content: '❌ Solo un miembro del staff puede cerrar este ticket.', ephemeral: true }).catch(() => {});
      }

      const confirmEmbed = new EmbedBuilder()
        .setTitle('⚠️ ¿Deseas cerrar este ticket?')
        .setDescription('Al confirmar, se guardará el registro de la conversación, se le enviará la transcripción al usuario y el canal será eliminado.')
        .setColor('#FF9900');

      const confirmRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('confirm_close_ticket').setLabel('Confirmar Cierre').setEmoji('✅').setStyle(ButtonStyle.Danger)
      );

      await interaction.reply({ embeds: [confirmEmbed], components: [confirmRow] }).catch(() => {});
      return;
    }

    // 6. CONFIRMAR CIERRE Y GENERAR TRANSCRIPT
    if (interaction.isButton() && interaction.customId === 'confirm_close_ticket') {
      if (!interaction.member.permissions.has(PermissionFlagsBits.ManageMessages) && 
          !interaction.member.permissions.has(PermissionFlagsBits.Administrator)) {
        return interaction.reply({ content: '❌ Solo un miembro del staff puede ejecutar esta acción.', ephemeral: true }).catch(() => {});
      }

      const channel = interaction.channel;

      const topicData = Object.fromEntries((channel.topic || '').split(';').map(part => {
        const i = part.indexOf('=');
        return i > -1 ? [part.slice(0, i), part.slice(i + 1)] : [part, ''];
      }));
      const ticketOwnerId = topicData.owner || channel.permissionOverwrites.cache.find(
        p => p.type === 1 && p.id !== client.user.id && p.allow.has(PermissionFlagsBits.ViewChannel)
      )?.id || null;
      const claimedStaffId = topicData.claimed || interaction.user.id;
      sumarTicketCerrado(claimedStaffId);
      const ticketOwner = ticketOwnerId ? await interaction.guild.members.fetch(ticketOwnerId).catch(() => null) : null;

      await interaction.update({ content: '🔒 Generando transcripción HTML y cerrando el ticket...', embeds: [], components: [] }).catch(() => {});

      let allMessages = [];
      let lastId;
      while (true) {
        const options = { limit: 100 };
        if (lastId) options.before = lastId;
        const messages = await channel.messages.fetch(options).catch(() => null);
        if (!messages || messages.size === 0) break;
        allMessages.push(...messages.values());
        if (messages.size < 100) break;
        lastId = messages.last().id;
      }
      allMessages.reverse();

      const esc = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      const format = value => esc(value).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>').replace(/\n/g, '<br>');
      const speakers = new Map();
      for (const msg of allMessages) {
        if (!msg.author.bot) {
          const item = speakers.get(msg.author.id) || { name: msg.author.tag, count: 0, avatar: msg.author.displayAvatarURL({ extension: 'png', size: 64 }) };
          item.count++;
          speakers.set(msg.author.id, item);
        }
      }
      const speakerList = [...speakers.entries()].map(([id, data]) => ({ id, ...data })).sort((x, y) => y.count - x.count);
      const openedAt = channel.createdAt ? channel.createdAt.toLocaleString('es-MX') : 'No disponible';
      const closedAt = new Date().toLocaleString('es-MX');
      const ownerText = ticketOwner ? ticketOwner.user.tag + ' (' + ticketOwner.id + ')' : (ticketOwnerId || 'No identificado');
      const claimant = await client.users.fetch(claimedStaffId).catch(() => null);
      const claimantText = claimant ? claimant.tag + ' (' + claimant.id + ')' : claimedStaffId;

      const countRows = speakerList.length ? speakerList.map(person =>
        '<tr><td><img class="avatar" src="' + esc(person.avatar) + '" alt=""></td><td>' + esc(person.name) +
        '<small>' + esc(person.id) + '</small></td><td class="count">' + person.count + '</td></tr>'
      ).join('') : '<tr><td colspan="3">No se registraron mensajes de usuarios.</td></tr>';

      const messageCards = allMessages.map(msg => {
        const avatar = msg.author.displayAvatarURL({ extension: 'png', size: 64 });
        const content = msg.content ? format(msg.content) : '<span class="muted">Sin texto</span>';
        const files = [...msg.attachments.values()].map(att => {
          const url = esc(att.url);
          const name = esc(att.name || 'Archivo adjunto');
          if (/\.(png|jpe?g|gif|webp)$/i.test(att.name || att.url)) {
            return '<a class="attachment image-attachment" href="' + url + '" target="_blank"><img src="' + url + '" alt="' + name + '"><span>' + name + '</span></a>';
          }
          return '<a class="attachment" href="' + url + '" target="_blank">📎 ' + name + '</a>';
        }).join('');
        const embeds = msg.embeds.map(embed => '<div class="embed-note"><strong>' + esc(embed.title || 'Contenido incrustado') +
          '</strong>' + (embed.description ? '<p>' + format(embed.description) + '</p>' : '') + '</div>').join('');
        return '<article class="message"><img class="avatar large" src="' + esc(avatar) + '" alt=""><div class="message-body">' +
          '<div class="message-head"><strong>' + esc(msg.author.tag) + '</strong><span class="id">' + esc(msg.author.id) +
          '</span><time>' + esc(msg.createdAt.toLocaleString('es-MX')) + '</time></div><div class="content">' + content +
          '</div>' + (files ? '<div class="attachments">' + files + '</div>' : '') + embeds + '</div></article>';
      }).join('\n');

      const html = '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>Transcripción ' + esc(channel.name) + ' | PeakMc</title><style>' +
        ':root{color-scheme:dark;--bg:#0b0d12;--panel:#121620;--panel2:#191f2b;--line:#293140;--text:#edf0f5;--muted:#9ba5b5;--red:#e53935}' +
        '*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at top,#261316 0,#0b0d12 48%);color:var(--text);font:15px/1.6 Inter,Segoe UI,Arial,sans-serif}' +
        '.wrap{max-width:1100px;margin:36px auto;padding:0 20px}.hero{padding:30px;border:1px solid #54272b;border-radius:18px;background:linear-gradient(135deg,#291417,#151922 70%);box-shadow:0 16px 50px #0006}' +
        '.brand{color:#ff7772;font-size:12px;font-weight:800;letter-spacing:3px;text-transform:uppercase}.hero h1{margin:8px 0 4px;font-size:clamp(24px,4vw,36px)}.sub,.muted,.id,time{color:var(--muted)}' +
        '.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin:18px 0}.stat,.section{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:18px}' +
        '.stat span{display:block;color:var(--muted);font-size:12px;text-transform:uppercase;letter-spacing:1px}.stat strong{display:block;margin-top:5px;overflow-wrap:anywhere}' +
        '.section{margin:16px 0}.section h2{margin:0 0 14px;font-size:18px}.table{width:100%;border-collapse:collapse}.table td{padding:10px;border-bottom:1px solid var(--line)}' +
        '.avatar{width:30px;height:30px;border-radius:50%;vertical-align:middle}.avatar.large{width:38px;height:38px}.table small{display:block;color:var(--muted);font-size:11px}.count{text-align:right;font-weight:800;color:#ff7772}' +
        '.message{display:flex;gap:12px;padding:16px 0;border-bottom:1px solid var(--line)}.message-body{min-width:0;flex:1}.message-head{display:flex;align-items:baseline;gap:9px;flex-wrap:wrap}.message-head time{margin-left:auto;font-size:12px}.content{margin-top:5px;overflow-wrap:anywhere}' +
        '.content a,.attachment{color:#ff8580}.attachments{display:flex;gap:10px;flex-wrap:wrap;margin-top:10px}.attachment{display:inline-flex;align-items:center;gap:8px;padding:8px 11px;border:1px solid var(--line);border-radius:9px;background:var(--panel2);text-decoration:none}' +
        '.image-attachment{display:flex;flex-direction:column;align-items:flex-start}.image-attachment img{max-width:min(360px,100%);max-height:260px;border-radius:8px;object-fit:contain}.embed-note{margin-top:9px;padding:10px 13px;border-left:3px solid var(--red);background:var(--panel2);border-radius:4px 9px 9px 4px}.embed-note p{margin:5px 0 0;color:#c8ced8}' +
        'footer{text-align:center;color:var(--muted);font-size:12px;padding:22px}@media(max-width:600px){.wrap{margin:16px auto;padding:0 12px}.hero{padding:21px}.message-head time{width:100%;margin:0}.section{padding:13px}}' +
        '</style></head><body><main class="wrap"><header class="hero"><div class="brand">PeakMc · Ticket archive</div><h1>' + esc(channel.name) +
        '</h1><div class="sub">Transcripción completa de la conversación</div></header><section class="grid">' +
        '<div class="stat"><span>Usuario que abrió</span><strong>' + esc(ownerText) + '</strong></div>' +
        '<div class="stat"><span>Staff que reclamó</span><strong>' + esc(claimantText) + '</strong></div>' +
        '<div class="stat"><span>Abierto</span><strong>' + esc(openedAt) + '</strong></div>' +
        '<div class="stat"><span>Cerrado</span><strong>' + esc(closedAt) + '</strong></div>' +
        '<div class="stat"><span>Mensajes registrados</span><strong>' + allMessages.length + '</strong></div>' +
        '<div class="stat"><span>Personas que hablaron</span><strong>' + speakerList.length + '</strong></div></section>' +
        '<section class="section"><h2>Actividad por usuario</h2><table class="table"><tbody>' + countRows + '</tbody></table></section>' +
        '<section class="section"><h2>Conversación</h2>' + (messageCards || '<p class="muted">No hay mensajes para mostrar.</p>') +
        '</section><footer>PeakMc · Registro de soporte · Generado automáticamente</footer></main></body></html>';

      const safeName = channel.name.replace(/[^a-z0-9-_]/gi, '-').slice(0, 70);
      const transcriptBuffer = Buffer.from(html, 'utf8');
      const logChannel = config.ticketLogsChannelId ? await interaction.guild.channels.fetch(config.ticketLogsChannelId).catch(() => null) : null;
      if (logChannel && logChannel.isTextBased()) {
        const speakerFields = [];
        let speakerChunk = '';
        for (const person of speakerList) {
          const line = '• <@' + person.id + '> — **' + person.count + '** mensaje(s)\n';
          if (speakerChunk.length + line.length > 950) {
            speakerFields.push({ name: speakerFields.length === 0 ? 'Mensajes por persona' : 'Mensajes por persona (continuación)', value: speakerChunk });
            speakerChunk = '';
          }
          speakerChunk += line;
        }
        if (speakerChunk) speakerFields.push({ name: speakerFields.length === 0 ? 'Mensajes por persona' : 'Mensajes por persona (continuación)', value: speakerChunk });
        if (speakerFields.length === 0) speakerFields.push({ name: 'Mensajes por persona', value: 'No se registraron mensajes de usuarios.' });
        const logEmbed = new EmbedBuilder().setTitle('📁 Ticket cerrado · PeakMc').setColor(COLOR_PEAKMC)
          .addFields(
            { name: 'Ticket', value: channel.name.slice(0, 1024), inline: true },
            { name: 'Usuario que abrió', value: ticketOwner ? ticketOwner.toString() : (ticketOwnerId ? '<@' + ticketOwnerId + '>' : 'No identificado'), inline: true },
            { name: 'Staff que reclamó', value: '<@' + claimedStaffId + '>', inline: true },
            { name: 'Mensajes', value: String(allMessages.length), inline: true },
            { name: 'Personas que hablaron', value: String(speakerList.length), inline: true },
            ...speakerFields.slice(0, 20)
          ).setFooter({ text: 'Cerrado por ' + interaction.user.tag }).setTimestamp();
        await logChannel.send({
          embeds: [logEmbed],
          files: [new AttachmentBuilder(transcriptBuffer, { name: 'PeakMc-transcript-' + safeName + '.html' })]
        }).catch(error => console.error('No se pudo enviar el log del ticket:', error));
      } else {
        console.warn('Canal de ticket logs no configurado o inaccesible. Usa /setup-ticketlogs.');
      }

      if (ticketOwner) {
        const dmEmbed = new EmbedBuilder().setTitle('Transcripción de tu ticket · PeakMc')
          .setDescription('Hola ' + ticketOwner.user.username + ', tu ticket **' + channel.name + '** en **' + interaction.guild.name +
            '** ha sido cerrado.\n\nAdjuntamos la transcripción HTML completa.\n\n⭐ **¿Cómo fue tu experiencia?**\nCalifica la atención recibida por el equipo de Staff usando el selector de abajo.')
          .setColor(COLOR_PEAKMC).setTimestamp();
        const ratingMenu = new StringSelectMenuBuilder().setCustomId('rate_staff_' + claimedStaffId)
          .setPlaceholder('Califica la atención recibida...')
          .addOptions(
            { label: '5 Estrellas - Excelente', value: '5', emoji: '⭐' },
            { label: '4 Estrellas - Buena', value: '4', emoji: '⭐' },
            { label: '3 Estrellas - Regular', value: '3', emoji: '⭐' },
            { label: '2 Estrellas - Mala', value: '2', emoji: '⭐' },
            { label: '1 Estrella - Muy Mala', value: '1', emoji: '⭐' }
          );
        await ticketOwner.send({
          embeds: [dmEmbed],
          files: [new AttachmentBuilder(transcriptBuffer, { name: 'PeakMc-transcript-' + safeName + '.html' })],
          components: [new ActionRowBuilder().addComponents(ratingMenu)]
        }).catch(() => console.log('No se pudo enviar el DM a ' + ticketOwner.user.tag + '.'));
      }

      setTimeout(() => {
        channel.delete().catch(() => {});
      }, 3000);
      return;
    }

    // 7. REGISTRAR CALIFICACIÓN DESDE DM
    if (interaction.isStringSelectMenu() && interaction.customId.startsWith('rate_staff_')) {
      const staffId = interaction.customId.replace('rate_staff_', '');
      const ratingVal = parseInt(interaction.values[0]);

      agregarCalificacion(staffId, ratingVal);

      const thanksEmbed = new EmbedBuilder()
        .setDescription(`✨ ¡Gracias por tu calificación de **${ratingVal}⭐**! Nos ayuda a mejorar el servicio.`)
        .setColor(COLOR_PEAKMC);

      await interaction.update({ 
        embeds: [thanksEmbed], 
        components: [] 
      }).catch(() => {});
      return;
    }

  } catch (error) {
    console.error('❌ Error en manejador de interacción:', error);
    if (!interaction.replied && !interaction.deferred) {
      await interaction.reply({ content: '❌ Hubo un error al procesar esta acción.', ephemeral: true }).catch(() => {});
    }
  }
});

client.login(process.env.DISCORD_TOKEN).catch((err) => {
  console.error('❌ Error al conectar con Discord:', err);
});
