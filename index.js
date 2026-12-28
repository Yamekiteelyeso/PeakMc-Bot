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

// --- ALMACENAMIENTO LOCAL CON RESPALDO ---
const DATA_DIR = path.resolve(process.env.DATA_DIR || __dirname);
try {
  fs.mkdirSync(DATA_DIR, { recursive: true });
} catch (error) {
  console.error('No se pudo crear DATA_DIR (' + DATA_DIR + '):', error);
  process.exit(1);
}

function escribirTemporalYReemplazar(filePath, serialized) {
  const tempPath = filePath + '.' + process.pid + '.tmp';
  let fd;
  try {
    fd = fs.openSync(tempPath, 'w');
    fs.writeFileSync(fd, serialized, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tempPath, filePath);
    return true;
  } catch (error) {
    if (fd !== undefined && fd !== null) {
      try { fs.closeSync(fd); } catch (_) {}
    }
    try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch (_) {}
    throw error;
  }
}

function guardarJsonSeguro(filePath, data) {
  const serialized = JSON.stringify(data, null, 2);
  const backupPath = filePath + '.bak';
  try {
    if (fs.existsSync(filePath)) {
      const backupTemp = backupPath + '.' + process.pid + '.tmp';
      fs.copyFileSync(filePath, backupTemp);
      fs.renameSync(backupTemp, backupPath);
    }
    return escribirTemporalYReemplazar(filePath, serialized);
  } catch (error) {
    console.error('No se pudo guardar ' + path.basename(filePath) + ':', error);
    return false;
  }
}

function leerJsonConRespaldo(filePath, fallback, validator) {
  const candidates = [filePath, filePath + '.bak'];
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    try {
      if (!fs.existsSync(candidate)) continue;
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (validator && !validator(parsed)) throw new Error('Formato JSON no válido');
      if (i === 1) {
        console.warn('Se recuperaron los datos desde el respaldo de ' + path.basename(filePath) + '.');
        try {
          escribirTemporalYReemplazar(filePath, JSON.stringify(parsed, null, 2));
        } catch (restoreError) {
          console.error('No se pudo restaurar el archivo principal desde el respaldo:', restoreError);
        }
      }
      return parsed;
    } catch (error) {
      console.error('No se pudo leer ' + path.basename(candidate) + ':', error.message);
    }
  }
  return fallback;
}

// Configuración del bot. DATA_DIR permite utilizar un volumen persistente del hosting.
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
let config = leerJsonConRespaldo(CONFIG_FILE, {}, value => value && typeof value === 'object' && !Array.isArray(value));

function guardarConfig() {
  return guardarJsonSeguro(CONFIG_FILE, config);
}

// Estadísticas versionadas: conserva los formatos antiguos y evita duplicar cierres/valoraciones.
const STATS_FILE = path.join(DATA_DIR, 'ticketStats.json');

function normalizarEstadisticas(raw) {
  const staff = {};
  const source = raw && raw.version === 2 && raw.staff && typeof raw.staff === 'object'
    ? raw.staff
    : (raw && typeof raw === 'object' ? raw : {});

  for (const [id, data] of Object.entries(source)) {
    if (!/^\d{15,22}$/.test(id)) continue;
    const tickets = typeof data === 'number' ? data : Number(data && data.tickets) || 0;
    const ratingsRaw = data && Array.isArray(data.ratings) ? data.ratings : [];
    staff[id] = {
      tickets: Math.max(0, Math.floor(tickets)),
      ratings: ratingsRaw.map(Number).filter(value => Number.isInteger(value) && value >= 1 && value <= 5)
    };
  }

  return {
    version: 2,
    updatedAt: raw && raw.updatedAt ? raw.updatedAt : null,
    staff,
    processedTickets: raw && Array.isArray(raw.processedTickets) ? raw.processedTickets.filter(id => typeof id === 'string').slice(-100000) : [],
    ratedTickets: raw && Array.isArray(raw.ratedTickets) ? raw.ratedTickets.filter(id => typeof id === 'string').slice(-100000) : []
  };
}

function cargarEstadisticas() {
  const raw = leerJsonConRespaldo(
    STATS_FILE,
    {},
    value => value && typeof value === 'object' && !Array.isArray(value)
  );
  const normalized = normalizarEstadisticas(raw);
  if (!raw || raw.version !== 2 || !raw.staff) {
    const saved = guardarJsonSeguro(STATS_FILE, normalized);
    if (saved) console.log('Estadísticas migradas al formato persistente v2.');
  }
  return normalized;
}

let ticketStats = cargarEstadisticas();
console.log('💾 Directorio de datos: ' + DATA_DIR);
console.log('💾 Top Staff cargado: ' + Object.keys(ticketStats.staff).length + ' registros.');

function guardarEstadisticas() {
  ticketStats.updatedAt = new Date().toISOString();
  return guardarJsonSeguro(STATS_FILE, ticketStats);
}

function obtenerRegistroStaff(userId) {
  if (!ticketStats.staff[userId]) {
    ticketStats.staff[userId] = { tickets: 0, ratings: [] };
  }
  return ticketStats.staff[userId];
}

function sumarTicketCerrado(userId, ticketId) {
  if (!userId) return false;
  if (ticketId && ticketStats.processedTickets.includes(ticketId)) {
    console.warn('El cierre del ticket ' + ticketId + ' ya estaba registrado; se evita duplicarlo.');
    return true;
  }

  const staff = obtenerRegistroStaff(userId);
  staff.tickets += 1;
  if (ticketId) {
    ticketStats.processedTickets.push(ticketId);
    if (ticketStats.processedTickets.length > 100000) ticketStats.processedTickets.shift();
  }
  if (guardarEstadisticas()) return true;

  staff.tickets = Math.max(0, staff.tickets - 1);
  if (ticketId) ticketStats.processedTickets = ticketStats.processedTickets.filter(id => id !== ticketId);
  console.error('No se pudo confirmar el incremento de tickets para el staff ' + userId + '.');
  return false;
}

function agregarCalificacion(staffId, rating, ticketId) {
  if (!staffId || !Number.isInteger(rating) || rating < 1 || rating > 5) return false;
  const ratingKey = ticketId ? ticketId + ':' + staffId : null;
  if (ratingKey && ticketStats.ratedTickets.includes(ratingKey)) return false;

  const staff = obtenerRegistroStaff(staffId);
  staff.ratings.push(rating);
  if (ratingKey) {
    ticketStats.ratedTickets.push(ratingKey);
    if (ticketStats.ratedTickets.length > 100000) ticketStats.ratedTickets.shift();
  }
  if (guardarEstadisticas()) return true;

  staff.ratings.pop();
  if (ratingKey) ticketStats.ratedTickets = ticketStats.ratedTickets.filter(id => id !== ratingKey);
  return false;
}

function crearEmbedTopStaff(guild) {
  const entries = Object.entries(ticketStats.staff).map(([id, data]) => {
    const ratings = Array.isArray(data.ratings) ? data.ratings : [];
    const average = ratings.length > 0
      ? (ratings.reduce((total, value) => total + value, 0) / ratings.length).toFixed(1)
      : 'N/A';
    return { id, tickets: data.tickets || 0, average };
  }).sort((a, b) => b.tickets - a.tickets).slice(0, 10);

  if (entries.length === 0) return null;
  const medals = ['🥇', '🥈', '🥉'];
  const description = entries.map((item, index) => {
    const rank = medals[index] || '**' + (index + 1) + '.**';
    const rating = item.average === 'N/A' ? '' : ' ⭐ **' + item.average + '**';
    return rank + ' <@' + item.id + '> — **' + item.tickets + '** ticket' + (item.tickets === 1 ? '' : 's') + rating;
  }).join('\n');

  return new EmbedBuilder()
    .setTitle('🏆 Top Staff - Rendimiento y Atenciones')
    .setDescription(description)
    .setColor(COLOR_PEAKMC)
    .setFooter({ text: 'PeakMc • Panel Administrativo', iconURL: guild.iconURL() || BOT_AVATAR_URL })
    .setTimestamp();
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
process.on('unhandledRejection', (reason) => {
  console.error('❌ Error no controlado. El proceso terminará para que el hosting pueda reiniciarlo:', reason);
  process.exit(1);
});

process.on('uncaughtException', (err) => {
  console.error('❌ Excepción no controlada. El proceso terminará para que el hosting pueda reiniciarlo:', err);
  process.exit(1);
});

// --- 2. SERVIDOR KEEP-ALIVE (24/7) ---
const app = express();
const PORT = process.env.PORT || 3000;

app.get('/', (req, res) => res.status(200).send('PeakMc Bot está en línea.'));
app.get('/health', (req, res) => {
  const ready = typeof client !== 'undefined' && client.isReady();
  res.status(ready ? 200 : 503).json({ service: 'PeakMc Bot', status: ready ? 'online' : 'starting' });
});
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


const topStaffSlashCommand = new SlashCommandBuilder()
  .setName('topstaff')
  .setDescription('Muestra el Top 10 de tickets atendidos y valoración del Staff.')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

const slashCommands = [
  embedSlashCommand,
  setupBienvenidasCommand,
  setupBoostsCommand,
  setupTicketsCommand,
  setupTicketLogsCommand,
  topStaffSlashCommand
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
      console.log('✅ Comandos slash de PeakMc registrados globalmente.');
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

      const embedTop = crearEmbedTopStaff(message.guild);
      if (!embedTop) {
        return message.reply('Todavía no hay tickets registrados.').catch(() => {});
      }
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


    if (interaction.isChatInputCommand() && interaction.commandName === 'topstaff') {
      const embedTop = crearEmbedTopStaff(interaction.guild);
      if (!embedTop) {
        return interaction.reply({ content: 'Todavía no hay tickets registrados.', ephemeral: true });
      }
      return interaction.reply({ embeds: [embedTop] });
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
      sumarTicketCerrado(claimedStaffId, channel.id);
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
        const ratingMenu = new StringSelectMenuBuilder().setCustomId('rate_staff_' + claimedStaffId + '_' + channel.id)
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
      const ratingParts = interaction.customId.replace('rate_staff_', '').split('_');
      const staffId = ratingParts[0];
      const ticketId = ratingParts[1] || null;
      const ratingVal = parseInt(interaction.values[0], 10);
      const saved = agregarCalificacion(staffId, ratingVal, ticketId);

      const thanksEmbed = new EmbedBuilder()
        .setDescription(saved ? `¡Gracias por tu calificación de **${ratingVal}⭐**! Nos ayuda a mejorar el servicio.` : 'Esta valoración ya fue registrada o no se pudo guardar. Gracias por tu tiempo.')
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

if (!process.env.DISCORD_TOKEN || process.env.DISCORD_TOKEN === 'PEGA_AQUI_EL_TOKEN_DEL_BOT') {
  console.error('❌ Falta DISCORD_TOKEN. Configura el token en Environment Variables del hosting.');
  process.exit(1);
}

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('Cerrando PeakMc Bot por señal ' + signal + '...');
  try { client.destroy(); } catch (error) { console.error('Error cerrando Discord:', error); }
  process.exit(0);
}
process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

client.login(process.env.DISCORD_TOKEN).catch((err) => {
  console.error('❌ Error al conectar con Discord. Revisa DISCORD_TOKEN y los permisos de la aplicación:', err);
  process.exit(1);
});
