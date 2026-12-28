# PeakMc Bot

Bot de Discord desarrollado con Node.js 20 y discord.js v14.19.3 o superior. El panel de tickets utiliza Discord Components V2, formato Markdown y separadores nativos.

## Requisitos
- Node.js 20 o superior.
- Un bot creado en Discord Developer Portal.
- Variables de entorno configuradas en el panel del alojamiento.

## Instalación y arranque
1. Descarga o clona el repositorio.
2. Instala las dependencias con `npm install`.
3. Configura `DISCORD_TOKEN` en el panel del hosting.
4. Usa `npm start` como comando de inicio.

El archivo de entrada es `index.js`. No necesitas ejecutar `node index.js` manualmente si el panel ya utiliza `npm start`.

## Variables de entorno
- `DISCORD_TOKEN`: obligatorio. Token privado del bot.
- `DATA_DIR`: opcional. Ruta a la carpeta de datos persistentes que proporcione tu hosting. Si no se configura, el bot usa la misma carpeta donde está `index.js`.
- `PORT`: opcional. Normalmente el hosting lo define automáticamente para el endpoint HTTP de estado.

Nunca subas el token ni los archivos `.env` a GitHub.

## Intents de Discord
Activa en Discord Developer Portal:
- Server Members Intent
- Message Content Intent

## Configuración desde Discord
Los siguientes comandos son para administradores:

- `/setup-bienvenidas canal:#canal reglas:#canal social:#canal`: canal de bienvenidas y canales opcionales de reglas y social.
- `/setup-boosts canal:#canal recompensas:#canal`: canal de anuncios de Boost y canal opcional de recompensas.
- `/setup-tickets canal:#canal`: publica el panel de tickets. También permite configurar categorías por tipo y el rol de Staff.
- `/setup-ticketlogs canal:#canal`: canal para los registros de cierre y las transcripciones HTML.
- `/topstaff`: muestra el Top 10 de tickets atendidos y promedio de valoraciones.
- `!topstaff` o `!top-staff`: alternativa con prefijo para consultar el mismo ranking.

## Guardado de estadísticas y recuperación
Los datos se guardan en la carpeta definida por `DATA_DIR`:

- `ticketStats.json`: cantidad de tickets atendidos por cada miembro del Staff y sus valoraciones.
- `ticketStats.json.bak`: copia del estado anterior para recuperación si el archivo principal se daña.
- `config.json` y `config.json.bak`: configuración de canales, categorías y roles.

Cada cambio se escribe mediante un archivo temporal y sustitución atómica. Al iniciar, si el archivo principal no se puede leer, el bot intenta recuperar el respaldo. Los registros antiguos de `ticketStats.json` se migran automáticamente al nuevo formato. Los IDs de tickets cerrados y valoraciones ya guardadas evitan duplicados.

Los archivos de datos son locales al hosting y se excluyen de GitHub. Un reinicio normal del proceso no borra estos archivos.

**Importante para reinstalaciones y redeploys:** la carpeta indicada en `DATA_DIR` debe estar en un disco/volumen persistente del proveedor. Si el proveedor elimina el sistema de archivos al reinstalar el servidor, el bot no puede recuperar los datos desde GitHub; configura un volumen persistente o descarga copias de seguridad antes de reinstalar. Si ya tenías datos junto a `index.js`, no cambies `DATA_DIR` a otra carpeta vacía sin copiar allí `config.json`, `ticketStats.json` y sus respaldos.

## Permisos del bot
Concede al bot:
- Ver canales
- Enviar mensajes
- Insertar enlaces
- Adjuntar archivos
- Leer el historial de mensajes
- Gestionar canales

Los administradores que ejecuten los comandos setup deben tener permiso Administrador.

## Estado del servicio
Si el hosting proporciona `PORT`, el bot expone un endpoint HTTP básico en `/` que responde que PeakMc está en línea.

Los comandos slash se registran globalmente al iniciar el bot. Discord puede tardar un poco en mostrarlos.
