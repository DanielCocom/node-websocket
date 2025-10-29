// server.js

// --- 1. Importaciones ---
const http = require('http'); // Módulo HTTP nativo de Node
const express = require('express'); // Para la API REST
const { WebSocketServer } = require('ws'); // Para el WebSocket puro
// Importaciones de Swagger
const swaggerUi = require('swagger-ui-express');
const swaggerJsdoc = require('swagger-jsdoc');

// --- 2. Inicialización ---
const app = express();
const PORT = 3000;

// --- 3. Configuración del Servidor HTTP ---
// La clave es crear el servidor HTTP usando 'http' y pasarle la app de Express.
const server = http.createServer(app);

// --- 4. Configuración del Servidor de WebSocket (WSS) ---
// Creamos el WSS y le decimos que se "pegue" al servidor HTTP que creamos.
const wss = new WebSocketServer({ server });

// --- 5. Middlewares de Express ---
// Middleware para que Express entienda JSON
app.use(express.json());
// Middleware para servir archivos estáticos (nuestro index.html)
app.use(express.static('public'));

// --- 6. Almacenamiento simple (en memoria) ---
// En un proyecto real, esto sería una base de datos.
let mensajes = [];

// --- 7. Configuración de Swagger ---
const swaggerOptions = {
    definition: {
        openapi: '3.0.0',
        info: {
            title: 'API Híbrida (REST + WS)',
            version: '1.0.0',
            description: 'Documentación de la API REST para el proyecto híbrido',
        },
        servers: [
            {
                url: `http://localhost:${PORT}`,
                description: 'Servidor de desarrollo'
            }
        ],
    },
    // Apunta a los archivos que contienen las anotaciones de la API
    // ¡ASEGÚRATE DE QUE ESTE NOMBRE DE ARCHIVO SEA CORRECTO!
    apis: ['./server.js'], 
};
const swaggerSpec = swaggerJsdoc(swaggerOptions);

// --- 8. Ruta para la UI de Swagger ---
// Sirve la documentación en la ruta /api-docs
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// --- 9. Lógica del Servidor de WebSocket ---

// Función para transmitir un mensaje a TODOS los clientes conectados
function broadcast(mensaje) {
    console.log(`Transmitiendo a ${wss.clients.size} clientes`);
    wss.clients.forEach((client) => {
        // ws.OPEN es una constante que significa 1 (la conexión está abierta)
        if (client.readyState === 1) { 
            client.send(JSON.stringify(mensaje)); // Enviamos el mensaje (como string)
        }
    });
}

// Evento 'connection': se dispara cuando un nuevo cliente se conecta.
wss.on('connection', (ws) => {
    console.log('Cliente conectado al WebSocket');

    // Opcional: Enviar todos los mensajes antiguos al cliente que recién se conecta
    ws.send(JSON.stringify({
        tipo: 'historial',
        data: mensajes
    }));


    // Evento 'message': se dispara cuando el servidor recibe un mensaje de ESE cliente.
    ws.on('message', (messageBuffer) => {
        // messageBuffer es un Buffer, lo convertimos a string
        const messageString = messageBuffer.toString();
        console.log(`Mensaje recibido del cliente: ${messageString}`);

        try {
            // Asumimos que el ESP32 (o cliente) envía un JSON válido
            // Ej: {"usuario": "ESP32", "texto": "Temperatura: 25C"}
            const mensajeRecibido = JSON.parse(messageString);

            if (!mensajeRecibido.usuario || !mensajeRecibido.texto) {
                console.warn('Mensaje de formato desconocido, ignorando');
                return;
            }

            const nuevoMensaje = {
                usuario: mensajeRecibido.usuario,
                texto: mensajeRecibido.texto,
                fecha: new Date().toISOString()
            };

            // 1. Guardamos el mensaje (opcional, pero bueno para el historial)
            mensajes.push(nuevoMensaje);

            // 2. Transmitimos el mensaje a TODOS los clientes
            broadcast({
                tipo: 'nuevo_mensaje',
                data: nuevoMensaje
            });

        } catch (error) {
            console.error('Error al parsear JSON del cliente WS:', error);
            // Si el mensaje no es JSON, se podría manejar aquí
        }
    });

    // Evento 'close': se dispara cuando el cliente se desconecta.
    ws.on('close', () => {
        console.log('Cliente desconectado');
    });

    // Evento 'error': para manejar errores
    ws.on('error', (error) => {
        console.error('Error en WebSocket:', error);
    });
});

// --- 10. Lógica de la API REST (con anotaciones Swagger) ---

/**
 * @swagger
 * /api/mensajes:
 * get:
 * summary: Obtiene todos los mensajes
 * description: Retorna un array con el historial de todos los mensajes.
 * responses:
 * 200:
 * description: Lista de mensajes
 * content:
 * application/json:
 * schema:
 * type: array
 * items:
 * type: object
 * properties:
 * usuario:
 * type: string
 * example: "Usuario1"
 * texto:
 * type: string
 * example: "Hola mundo"
 * fecha:
 * type: string
 * format: date-time
 */
app.get('/api/mensajes', (req, res) => {
    res.json(mensajes);
});

/**
 * @swagger
 * /api/mensajes:
 * post:
 * summary: Envía un nuevo mensaje
 * description: Recibe un mensaje vía API REST, lo guarda y lo transmite a todos los clientes WebSocket.
 * requestBody:
 * required: true
 * content:
 * application/json:
 * schema:
 * type: object
 * properties:
 * usuario:
 * type: string
 * example: "Admin"
 * texto:
 * type: string
 * example: "Este es un anuncio importante"
 * responses:
 * 201:
 * description: Mensaje creado y transmitido
 * 400:
 * description: Datos de entrada inválidos
 */
app.post('/api/mensajes', (req, res) => {
    const { usuario, texto } = req.body;

    if (!usuario || !texto) {
        return res.status(400).json({ error: 'Usuario y texto son requeridos' });
    }

    const nuevoMensaje = {
        usuario,
        texto,
        fecha: new Date().toISOString()
    };

    // 1. Guardamos el mensaje
    mensajes.push(nuevoMensaje);

    // 2. ¡LA MAGIA! Transmitimos el nuevo mensaje a todos por WebSocket
    broadcast({
        tipo: 'nuevo_mensaje',
        data: nuevoMensaje
    });

    // 3. Respondemos a la petición REST
    res.status(201).json(nuevoMensaje);
});


// --- 11. Iniciar el Servidor ---
server.listen(PORT, () => {
    console.log(`Servidor híbrido (REST + WS) corriendo en http://localhost:${PORT}`);
    console.log(`Documentación de la API en http://localhost:${PORT}/api-docs`);
});