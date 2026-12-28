# PeakMc Bot

Bot de Discord desarrollado con discord.js v14.

## Requisitos
- Node.js 18 o superior.
- Un bot creado en Discord Developer Portal.
- Las variables de entorno configuradas en el panel del alojamiento.

## Instalación y arranque
```bash
npm install
npm start
```

En Bot-Hosting, selecciona Node.js 18 o superior y utiliza `npm start` como comando de inicio.

## Variable obligatoria
Configura `DISCORD_TOKEN` en Environment Variables del alojamiento. No publiques el token ni lo subas a GitHub.

## Intents de Discord
Activa en Discord Developer Portal:
- Server Members Intent
- Message Content Intent

## Configuración desde Discord
Los siguientes comandos son para administradores:

- `/setup-bienvenidas canal:#canal reglas:#canal social:#canal`: guarda el canal de bienvenidas y, opcionalmente, los canales de reglas y social.
- `/setup-boosts canal:#canal recompensas:#canal`: guarda el canal de anuncios de Boost y, opcionalmente, el canal de recompensas.
- `/setup-tickets canal:#canal`: publica el panel de tickets.
  - Opcionalmente selecciona las categorías Soporte, Dudas, Reporte, Tienda, Media y Postulaciones.
  - Opcionalmente selecciona el rol de Staff. Ese rol recibirá acceso a los canales de tickets.

La configuración se guarda automáticamente en `config.json`. Las estadísticas se guardan en `ticketStats.json`.

## Permisos del bot
Concede al bot, como mínimo:
- Ver canales
- Enviar mensajes
- Insertar enlaces
- Adjuntar archivos
- Leer el historial de mensajes
- Gestionar canales

Los administradores que ejecuten los comandos setup deben tener el permiso Administrador.

## Persistencia en el hosting
El bot escribe `config.json` y `ticketStats.json` en su carpeta de ejecución. Para conservar la configuración y el Top Staff después de reinstalar o redeplegar el servicio, el alojamiento debe conservar esos archivos o proporcionar almacenamiento/volumen persistente. Un reinicio normal conserva los archivos si el hosting no limpia el directorio.

## Importante
Los comandos slash se registran globalmente al iniciar el bot. Discord puede tardar un poco en mostrarlos. No compartas nunca el token del bot.
