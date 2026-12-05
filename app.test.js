/**
 * @file app.test.js
 * @description Suite integral de pruebas automatizadas del proyecto Antojitos.
 *              Cubre todos los módulos del sistema:
 *              1. Autenticación, Registro, Recuperación y Sesión de Usuario (Sidebar)
 *              2. Dashboard y Estadísticas
 *              3. Gestión de Insumos y Alertas de Stock
 *              4. Movimientos de Inventario (Entradas, Salidas y Descuento por Pedido)
 *              5. Gestión de Categorías
 *              6. Gestión de Productos, Menú Público y Recetas (Producto-Insumos)
 *              7. Clientes, Pedidos, Rastreo Público y Facturación
 *              8. Configuración del Negocio y Cambio de Contraseña
 *              9. Lógica de Dominio en Modelos y Capa DAO
 *
 *              Compatible con Jest (`npm test`) y con Node Test Runner (`node --test app.test.js`).
 */

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'clave_secreta_pruebas_jwt';

const assert = require('assert');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

// Compatibilidad dual: funciona tanto con Jest como con node --test
const nodeTest = typeof describe === 'undefined' ? require('node:test') : null;
const describeFn = typeof describe !== 'undefined' ? describe : nodeTest.describe;
const testFn = typeof test !== 'undefined' ? test : nodeTest.test;
const beforeAllFn = typeof beforeAll !== 'undefined' ? beforeAll : nodeTest.before;
const afterAllFn = typeof afterAll !== 'undefined' ? afterAll : nodeTest.after;

// Evitar que db.js abra conexiones reales a MySQL durante las pruebas unitarias/integración
const db = require('./db');
db.query = () => {};

// Middleware
const verificarToken = require('./middlewares/verificarToken');
const verificarAdmin = require('./middlewares/verificarAdmin');

// Controladores
const authController = require('./controllers/authController');
const usuarioController = require('./controllers/usuarioController');
const dashboardController = require('./controllers/dashboardController');
const insumoController = require('./controllers/insumoController');
const inventarioController = require('./controllers/inventarioController');
const categoriaController = require('./controllers/categoriaController');
const productoController = require('./controllers/productoController');
const clienteController = require('./controllers/clienteController');
const pedidoController = require('./controllers/pedidoController');
const configuracionController = require('./controllers/configuracionController');

// Modelos y DAOs
const usuarioModel = require('./models/usuarioModel');
const dashboardModel = require('./models/dashboardModel');
const insumoModel = require('./models/insumoModel');
const inventarioModel = require('./models/inventarioModel');
const categoriaModel = require('./models/categoriaModel');
const productoModel = require('./models/productoModel');
const clienteModel = require('./models/clienteModel');
const pedidoModel = require('./models/pedidoModel');
const configuracionModel = require('./models/configuracionModel');
const pedidoDAO = require('./dao/pedidoDAO');
const clienteDAO = require('./dao/clienteDAO');

// Conservar referencias originales de funciones de modelo antes de que sean mockeadas en tests de controladores
const crearFacturaReal = pedidoModel.crearFactura;
const agregarClienteReal = clienteModel.agregar;

/**
 * Simula una petición HTTP ejecutando la cadena de middlewares y controlador de una ruta
 * (por ejemplo: [verificarToken, productoController.agregar]) y retorna { status, body }.
 *
 * @param {Array<Function>} handlers - Arreglo de middlewares y controlador.
 * @param {Object} opciones - Datos de la petición ({ headers, body, params, file }).
 * @returns {Promise<{ status: number, body: Object }>}
 */
const ejecutarEndpoint = async (handlers, { headers = {}, body = {}, params = {}, file = null } = {}) => {
    const req = { headers, body, params, file };
    let statusCode = 200;
    let responseBody = null;
    let finalizado = false;

    const res = {
        status(code) {
            statusCode = code;
            return this;
        },
        json(data) {
            responseBody = data;
            finalizado = true;
            return this;
        }
    };

    for (const handler of handlers) {
        if (finalizado) break;
        let nextLlamado = false;
        const next = () => {
            nextLlamado = true;
        };
        await handler(req, res, next);
        if (!nextLlamado && !finalizado) break;
    }

    return { status: statusCode, body: responseBody };
};

describeFn('Suite Completa de Pruebas — Proyecto Antojitos', () => {
    let tokenValido;
    let headerAuth;

    beforeAllFn(() => {
        tokenValido = jwt.sign(
            { id: 1, rol: 'admin' },
            process.env.JWT_SECRET,
            { expiresIn: '1h' }
        );
        headerAuth = { authorization: `Bearer ${tokenValido}` };
    });

    afterAllFn(() => {
        if (typeof db.end === 'function') {
            db.end(() => {});
        }
    });

    /* ══════════════════════════════════════════════════════════════════════
     *  1. AUTENTICACIÓN, REGISTRO, RECUPERACIÓN Y SESIÓN DE USUARIO
     * ══════════════════════════════════════════════════════════════════════ */
    describeFn('1. Módulo de Autenticación y Sesión de Usuario (/api/auth)', () => {
        testFn('POST /login — Debe iniciar sesión correctamente y retornar token JWT y rol', async () => {
            const hashPassword = await bcrypt.hash('admin123', 10);
            usuarioModel.buscarPorCorreo = async () => [
                {
                    id_usuario: 1,
                    nombre: 'Admin Antojitos',
                    correo: 'admin@antojitos.com',
                    contrasena: hashPassword,
                    rol: 'admin'
                }
            ];

            const res = await ejecutarEndpoint([authController.login], {
                body: { correo: 'admin@antojitos.com', contrasena: 'admin123' }
            });

            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.mensaje, 'Login exitoso');
            assert.ok(res.body.token, 'Debe retornar un token JWT');
            assert.strictEqual(res.body.rol, 'admin');
        });

        testFn('POST /login — Debe responder 401 si el correo no existe', async () => {
            usuarioModel.buscarPorCorreo = async () => [];

            const res = await ejecutarEndpoint([authController.login], {
                body: { correo: 'noexiste@antojitos.com', contrasena: '123' }
            });

            assert.strictEqual(res.status, 401);
            assert.strictEqual(res.body.mensaje, 'Usuario no encontrado');
        });

        testFn('POST /login — Debe responder 401 si la contraseña es incorrecta', async () => {
            const hashPassword = await bcrypt.hash('correcta123', 10);
            usuarioModel.buscarPorCorreo = async () => [
                {
                    id_usuario: 1,
                    nombre: 'Admin Antojitos',
                    correo: 'admin@antojitos.com',
                    contrasena: hashPassword,
                    rol: 'admin'
                }
            ];

            const res = await ejecutarEndpoint([authController.login], {
                body: { correo: 'admin@antojitos.com', contrasena: 'incorrecta' }
            });

            assert.strictEqual(res.status, 401);
            assert.strictEqual(res.body.mensaje, 'Contraseña incorrecta');
        });

        testFn('POST /login/registrarse — Debe crear usuario (201) sin requerir token previo (registro desde login)', async () => {
            const nuevoUsuario = {
                nombre: 'Empleado Nuevo',
                correo: 'empleado@antojitos.com',
                contrasena: 'password123',
                rol: 'Trabajador'
            };

            usuarioModel.crearUsuario = async () => ({ insertId: 2 });
            const res = await ejecutarEndpoint([authController.registrarse], {
                body: nuevoUsuario
            });
            assert.strictEqual(res.status, 201);
            assert.strictEqual(res.body.mensaje, 'Usuario creado exitosamente!');
        });

        testFn('POST /login/registrarse — Debe responder 400 si el correo ya está registrado (ER_DUP_ENTRY)', async () => {
            usuarioModel.crearUsuario = async () => {
                const err = new Error('Duplicate entry');
                err.code = 'ER_DUP_ENTRY';
                throw err;
            };

            const res = await ejecutarEndpoint([verificarToken, authController.registrarse], {
                headers: headerAuth,
                body: {
                    nombre: 'Duplicado',
                    correo: 'admin@antojitos.com',
                    contrasena: 'password123',
                    rol: 'admin'
                }
            });

            assert.strictEqual(res.status, 400);
            assert.strictEqual(res.body.mensaje, 'El correo ya está registrado');
        });

        testFn('POST /login/recuperar-contrasena — Debe generar código si el correo existe (200) y responder 404 si no existe', async () => {
            // Correo existente
            usuarioModel.buscarPorCorreo = async () => [{ id_usuario: 1, nombre: 'Admin', correo: 'admin@antojitos.com' }];
            const resOk = await ejecutarEndpoint([authController.recuperarContrasena], {
                body: { correo: 'admin@antojitos.com' }
            });
            assert.strictEqual(resOk.status, 200);
            assert.ok(resOk.body.mensaje.includes('código de verificación'));
            assert.ok(authController.codigosRecuperacion.has('admin@antojitos.com'));

            // Correo inexistente
            usuarioModel.buscarPorCorreo = async () => [];
            const res404 = await ejecutarEndpoint([authController.recuperarContrasena], {
                body: { correo: 'desconocido@antojitos.com' }
            });
            assert.strictEqual(res404.status, 404);
            assert.strictEqual(res404.body.mensaje, 'Usuario no encontrado');
        });

        testFn('POST /login/restablecer-contrasena — Debe rechazar código inválido (400) y actualizar contraseña con código válido (200)', async () => {
            usuarioModel.buscarPorCorreo = async () => [{ id_usuario: 1, nombre: 'Admin', correo: 'admin@antojitos.com' }];
            await ejecutarEndpoint([authController.recuperarContrasena], {
                body: { correo: 'admin@antojitos.com' }
            });
            const registro = authController.codigosRecuperacion.get('admin@antojitos.com');

            // Código incorrecto
            const resInvalido = await ejecutarEndpoint([authController.restablecerContrasena], {
                body: { correo: 'admin@antojitos.com', codigo: '000000', nuevaContrasena: 'nuevaPassword123' }
            });
            assert.strictEqual(resInvalido.status, 400);
            assert.strictEqual(resInvalido.body.mensaje, 'Código inválido o expirado.');

            // Código válido
            usuarioModel.actualizarContrasena = async () => ({ affectedRows: 1 });
            const resOk = await ejecutarEndpoint([authController.restablecerContrasena], {
                body: { correo: 'admin@antojitos.com', codigo: registro.codigo, nuevaContrasena: 'nuevaPassword123' }
            });
            assert.strictEqual(resOk.status, 200);
            assert.ok(resOk.body.mensaje.includes('Contraseña restablecida'));
            assert.strictEqual(authController.codigosRecuperacion.has('admin@antojitos.com'), false);
        });

        testFn('GET /usuario/sesion — Debe rechazar sin token (401) y retornar nombre y rol para el sidebar con token válido', async () => {
            // Sin token
            const resSinToken = await ejecutarEndpoint([verificarToken, usuarioController.usuSesion]);
            assert.strictEqual(resSinToken.status, 401);

            // Con token válido
            usuarioModel.usuarioSesion = async () => [{ nombre: 'Pauly Admin', rol: 'admin' }];
            const resConToken = await ejecutarEndpoint([verificarToken, usuarioController.usuSesion], {
                headers: headerAuth
            });
            assert.strictEqual(resConToken.status, 200);
            assert.strictEqual(resConToken.body.nombre, 'Pauly Admin');
            assert.strictEqual(resConToken.body.rol, 'admin');

            // Usuario no encontrado en BD
            usuarioModel.usuarioSesion = async () => [];
            const res404 = await ejecutarEndpoint([verificarToken, usuarioController.usuSesion], {
                headers: headerAuth
            });
            assert.strictEqual(res404.status, 404);
            assert.strictEqual(res404.body.error, 'Usuario no encontrado');
        });
    });

    /* ══════════════════════════════════════════════════════════════════════
     *  2. MÓDULO DE DASHBOARD
     * ══════════════════════════════════════════════════════════════════════ */
    describeFn('2. Módulo de Dashboard (/api/auth/dashboard)', () => {
        testFn('GET /dashboard/estadisticas — Debe rechazar con 401 sin token y retornar estadísticas con token válido', async () => {
            // Sin token
            const resSinToken = await ejecutarEndpoint([verificarToken, dashboardController.obtenerEstadisticas]);
            assert.strictEqual(resSinToken.status, 401);

            // Con token válido
            dashboardModel.obtenerEstadisticas = async () => ({
                pedidosHoy: 12,
                pendientes: 3,
                ingresos: 245000,
                populares: [{ nombre: 'Hamburguesa Doble', total_vendido: 18 }]
            });

            const resConToken = await ejecutarEndpoint([verificarToken, dashboardController.obtenerEstadisticas], {
                headers: headerAuth
            });
            assert.strictEqual(resConToken.status, 200);
            assert.strictEqual(resConToken.body.pedidosHoy, 12);
            assert.strictEqual(resConToken.body.pendientes, 3);
            assert.strictEqual(resConToken.body.ingresos, 245000);
            assert.strictEqual(resConToken.body.populares.length, 1);
        });

        testFn('GET /dashboard/estadisticasmenu — Debe retornar productos populares públicamente sin requerir token', async () => {
            dashboardModel.obtenerProductosPopulares = async () => [
                { nombre: 'Perro Especial', precio: 18000, total_vendido: 25 }
            ];

            const res = await ejecutarEndpoint([dashboardController.obtenerProductosPopulares]);
            assert.strictEqual(res.status, 200);
            assert.ok(Array.isArray(res.body.productosmenu));
            assert.strictEqual(res.body.productosmenu[0].nombre, 'Perro Especial');
        });
    });

    /* ══════════════════════════════════════════════════════════════════════
     *  3. MÓDULO DE INSUMOS Y ALERTAS DE STOCK
     * ══════════════════════════════════════════════════════════════════════ */
    describeFn('3. Módulo de Gestión de Insumos (/api/auth)', () => {
        testFn('GET /consultar — Debe rechazar con 401 sin token o con token inválido, y listar insumos con token válido', async () => {
            // Sin token
            const resSinToken = await ejecutarEndpoint([verificarToken, insumoController.consultar]);
            assert.strictEqual(resSinToken.status, 401);
            assert.strictEqual(resSinToken.body.error, 'Token no proporcionado');

            // Token inválido
            const resInvalido = await ejecutarEndpoint([verificarToken, insumoController.consultar], {
                headers: { authorization: 'Bearer token_invalido' }
            });
            assert.strictEqual(resInvalido.status, 401);
            assert.strictEqual(resInvalido.body.error, 'Token inválido');

            // Con token válido
            insumoModel.consultarTodos = async () => [
                { id_insumo: 1, nombre: 'Queso Mozzarella', unidad_medida: 'kg', cantidad_disponible: 15, stock_minimo: 5 }
            ];
            const resOk = await ejecutarEndpoint([verificarToken, insumoController.consultar], {
                headers: headerAuth
            });
            assert.strictEqual(resOk.status, 200);
            assert.strictEqual(resOk.body[0].nombre, 'Queso Mozzarella');
        });

        testFn('POST /agregar — Debe validar token (401), validar campos (400) y agregar insumo (200)', async () => {
            const nuevoInsumo = { nombre: 'Harina de Trigo', unidad: 'kg', cantidad: 20, stock: 5 };

            // Sin token
            const resSinToken = await ejecutarEndpoint([verificarToken, insumoController.agregar], {
                body: nuevoInsumo
            });
            assert.strictEqual(resSinToken.status, 401);

            // Datos inválidos (cantidad negativa o nombre vacío)
            const resInvalido = await ejecutarEndpoint([verificarToken, insumoController.agregar], {
                headers: headerAuth,
                body: { nombre: '', unidad: 'kg', cantidad: -5, stock: 2 }
            });
            assert.strictEqual(resInvalido.status, 400);

            // Con token válido y datos correctos
            insumoModel.agregar = async () => ({ insertId: 10 });
            const resOk = await ejecutarEndpoint([verificarToken, insumoController.agregar], {
                headers: headerAuth,
                body: nuevoInsumo
            });
            assert.strictEqual(resOk.status, 200);
            assert.strictEqual(resOk.body.mensaje, 'Insumo agregado correctamente');
        });

        testFn('PUT /actualizar/:id_insumo — Debe validar token (401), manejar 404 si no existe y actualizar (200)', async () => {
            const datos = { nombre: 'Harina Especial', unidad_medida: 'kg', cantidad_disponible: 30, stock_minimo: 5 };

            // Sin token
            const resSinToken = await ejecutarEndpoint([verificarToken, insumoController.actualizar], {
                params: { id_insumo: '1' },
                body: datos
            });
            assert.strictEqual(resSinToken.status, 401);

            // Insumo no encontrado
            insumoModel.actualizar = async () => ({ affectedRows: 0 });
            const res404 = await ejecutarEndpoint([verificarToken, insumoController.actualizar], {
                headers: headerAuth,
                params: { id_insumo: '999' },
                body: datos
            });
            assert.strictEqual(res404.status, 404);
            assert.strictEqual(res404.body.error, 'Insumo no encontrado');

            // Actualización exitosa
            insumoModel.actualizar = async () => ({ affectedRows: 1 });
            const resOk = await ejecutarEndpoint([verificarToken, insumoController.actualizar], {
                headers: headerAuth,
                params: { id_insumo: '1' },
                body: datos
            });
            assert.strictEqual(resOk.status, 200);
            assert.strictEqual(resOk.body.mensaje, 'Insumo actualizado correctamente');
        });

        testFn('DELETE /eliminar/:id_insumo — Debe validar token (401), manejar 404 si no existe y eliminar (200)', async () => {
            // Sin token
            const resSinToken = await ejecutarEndpoint([verificarToken, insumoController.eliminar], {
                params: { id_insumo: '1' }
            });
            assert.strictEqual(resSinToken.status, 401);

            // No encontrado
            insumoModel.eliminar = async () => ({ affectedRows: 0 });
            const res404 = await ejecutarEndpoint([verificarToken, insumoController.eliminar], {
                headers: headerAuth,
                params: { id_insumo: '999' }
            });
            assert.strictEqual(res404.status, 404);

            // Eliminación exitosa
            insumoModel.eliminar = async () => ({ affectedRows: 1 });
            const resOk = await ejecutarEndpoint([verificarToken, insumoController.eliminar], {
                headers: headerAuth,
                params: { id_insumo: '1' }
            });
            assert.strictEqual(resOk.status, 200);
            assert.strictEqual(resOk.body.mensaje, 'Insumo eliminado correctamente');
        });

        testFn('GET /insumos/alertas — Debe rechazar con 401 sin token y retornar alertas de bajo stock con token válido', async () => {
            // Sin token
            const resSinToken = await ejecutarEndpoint([verificarToken, insumoController.obtenerAlertas]);
            assert.strictEqual(resSinToken.status, 401);

            // Con token válido
            insumoModel.obtenerAlertas = async () => [
                { id_insumo: 2, nombre: 'Salsa de Tomate', cantidad_disponible: 2, stock_minimo: 5 }
            ];
            const resOk = await ejecutarEndpoint([verificarToken, insumoController.obtenerAlertas], {
                headers: headerAuth
            });
            assert.strictEqual(resOk.status, 200);
            assert.strictEqual(resOk.body.length, 1);
            assert.strictEqual(resOk.body[0].nombre, 'Salsa de Tomate');
        });
    });

    /* ══════════════════════════════════════════════════════════════════════
     *  4. MÓDULO DE INVENTARIO (ENTRADAS, SALIDAS Y DESCUENTO AUTOMÁTICO)
     * ══════════════════════════════════════════════════════════════════════ */
    describeFn('4. Módulo de Inventario (/api/auth/insumos y /inventario)', () => {
        testFn('POST /insumos/entrada — Debe rechazar sin token (401), validar datos (400) y registrar entrada con token', async () => {
            const payload = { id_insumo: 1, cantidad: 10, motivo: 'Compra a proveedor' };

            // Sin token
            const resSinToken = await ejecutarEndpoint([verificarToken, inventarioController.registrarEntrada], {
                body: payload
            });
            assert.strictEqual(resSinToken.status, 401);

            // Datos inválidos (sin motivo o cantidad <= 0)
            const resInvalido = await ejecutarEndpoint([verificarToken, inventarioController.registrarEntrada], {
                headers: headerAuth,
                body: { id_insumo: 1, cantidad: 0, motivo: '' }
            });
            assert.strictEqual(resInvalido.status, 400);

            // Entrada exitosa
            insumoModel.sumarCantidad = async () => ({ affectedRows: 1 });
            inventarioModel.registrarMovimiento = async () => ({ insertId: 1 });
            const resOk = await ejecutarEndpoint([verificarToken, inventarioController.registrarEntrada], {
                headers: headerAuth,
                body: payload
            });
            assert.strictEqual(resOk.status, 200);
            assert.strictEqual(resOk.body.mensaje, 'Entrada registrada exitosamente');
        });

        testFn('POST /insumos/salida — Debe rechazar sin token (401), validar stock insuficiente (400) y registrar salida (200)', async () => {
            const payload = { id_insumo: 1, cantidad: 5, motivo: 'Merma de cocina' };

            // Sin token
            const resSinToken = await ejecutarEndpoint([verificarToken, inventarioController.registrarSalida], {
                body: payload
            });
            assert.strictEqual(resSinToken.status, 401);

            // Stock insuficiente
            insumoModel.restarCantidad = async () => ({ affectedRows: 0 });
            const resSinStock = await ejecutarEndpoint([verificarToken, inventarioController.registrarSalida], {
                headers: headerAuth,
                body: payload
            });
            assert.strictEqual(resSinStock.status, 400);
            assert.strictEqual(resSinStock.body.error, 'Stock insuficiente o insumo inexistente');

            // Salida exitosa
            insumoModel.restarCantidad = async () => ({ affectedRows: 1 });
            inventarioModel.registrarMovimiento = async () => ({ insertId: 2 });
            const resOk = await ejecutarEndpoint([verificarToken, inventarioController.registrarSalida], {
                headers: headerAuth,
                body: payload
            });
            assert.strictEqual(resOk.status, 200);
            assert.strictEqual(resOk.body.mensaje, 'Salida registrada exitosamente');
        });

        testFn('POST /inventario/descontar — Debe descontar proporcionalmente los insumos de cada producto del pedido', async () => {
            const descuentosRealizados = [];
            inventarioModel.obtenerDetallePedido = async () => [
                { id_producto: 10, cantidad: 2 } // 2 hamburguesas
            ];
            inventarioModel.obtenerInsumosPorProducto = async () => [
                { id_insumo: 1, cantidad_requerida: 3 }, // 3 lonjas de queso c/u → total 6
                { id_insumo: 2, cantidad_requerida: 1 }  // 1 pan c/u → total 2
            ];
            inventarioModel.descontarInsumo = async (id_insumo, cantidad) => {
                descuentosRealizados.push({ id_insumo, cantidad });
                return { affectedRows: 1 };
            };

            const res = await ejecutarEndpoint([inventarioController.descontarInventario], {
                body: { id_pedido: 50 }
            });

            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.mensaje, 'Inventario actualizado correctamente');
            assert.deepStrictEqual(descuentosRealizados, [
                { id_insumo: 1, cantidad: 6 },
                { id_insumo: 2, cantidad: 2 }
            ]);
        });
    });

    /* ══════════════════════════════════════════════════════════════════════
     *  5. MÓDULO DE CATEGORÍAS
     * ══════════════════════════════════════════════════════════════════════ */
    describeFn('5. Módulo de Categorías (/api/auth)', () => {
        testFn('GET /consultarCategoria — Debe rechazar sin token (401) y retornar categorías con token válido (200)', async () => {
            const resSinToken = await ejecutarEndpoint([verificarToken, categoriaController.consultar]);
            assert.strictEqual(resSinToken.status, 401);

            categoriaModel.consultarTodas = async () => [
                { id_categoria: 1, nombre: 'Hamburguesas', descripcion: 'Artesanales', estado: 'activa' }
            ];
            const resOk = await ejecutarEndpoint([verificarToken, categoriaController.consultar], {
                headers: headerAuth
            });
            assert.strictEqual(resOk.status, 200);
            assert.strictEqual(resOk.body[0].nombre, 'Hamburguesas');
        });

        testFn('POST /agregarCategoria — Debe rechazar sin token (401) y agregar categoría con token válido (200)', async () => {
            const nuevaCat = { nombre: 'Bebidas', descripcion: 'Gaseosas y jugos', estado: 'activa' };

            const resSinToken = await ejecutarEndpoint([verificarToken, categoriaController.agregar], {
                body: nuevaCat
            });
            assert.strictEqual(resSinToken.status, 401);

            categoriaModel.agregar = async () => ({ insertId: 3 });
            const resOk = await ejecutarEndpoint([verificarToken, categoriaController.agregar], {
                headers: headerAuth,
                body: nuevaCat
            });
            assert.strictEqual(resOk.status, 200);
            assert.strictEqual(resOk.body.mensaje, 'Categoría agregada correctamente');
        });

        testFn('PUT /actualizarCategoria/:id_categoria — Debe rechazar sin token (401) y actualizar con token válido (200)', async () => {
            const datosCat = { nombre: 'Bebidas Frías', descripcion: 'Jugos naturales', estado: 'activa' };

            const resSinToken = await ejecutarEndpoint([verificarToken, categoriaController.actualizar], {
                params: { id_categoria: '3' },
                body: datosCat
            });
            assert.strictEqual(resSinToken.status, 401);

            categoriaModel.actualizar = async () => ({ affectedRows: 1 });
            const resOk = await ejecutarEndpoint([verificarToken, categoriaController.actualizar], {
                headers: headerAuth,
                params: { id_categoria: '3' },
                body: datosCat
            });
            assert.strictEqual(resOk.status, 200);
            assert.strictEqual(resOk.body.mensaje, 'Categoría actualizada correctamente');
        });

        testFn('PUT /categorias/desactivar/:id_categoria — Debe rechazar sin token (401) y cambiar estado con token válido (200)', async () => {
            const resSinToken = await ejecutarEndpoint([verificarToken, categoriaController.cambiarEstado], {
                params: { id_categoria: '3' },
                body: { estado: 'inactiva' }
            });
            assert.strictEqual(resSinToken.status, 401);

            categoriaModel.cambiarEstado = async () => ({ affectedRows: 1 });
            const resOk = await ejecutarEndpoint([verificarToken, categoriaController.cambiarEstado], {
                headers: headerAuth,
                params: { id_categoria: '3' },
                body: { estado: 'inactiva' }
            });
            assert.strictEqual(resOk.status, 200);
            assert.strictEqual(resOk.body.mensaje, 'Estado actualizado correctamente');
        });
    });

    /* ══════════════════════════════════════════════════════════════════════
     *  6. MÓDULO DE PRODUCTOS, MENÚ PÚBLICO Y RECETAS
     * ══════════════════════════════════════════════════════════════════════ */
    describeFn('6. Módulo de Productos y Recetas (/api/auth)', () => {
        testFn('GET /consultarMenu — Debe retornar los productos disponibles públicamente sin requerir token', async () => {
            productoModel.consultarMenu = async () => [
                { id_producto: 1, nombre: 'Hamburguesa Clásica', precio: 16000, disponible: 1 }
            ];

            const res = await ejecutarEndpoint([productoController.consultarMenu]);
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body[0].nombre, 'Hamburguesa Clásica');
        });

        testFn('GET /consultarProducto — Debe rechazar sin token (401) y retornar catálogo completo con token válido (200)', async () => {
            const resSinToken = await ejecutarEndpoint([verificarToken, productoController.consultar]);
            assert.strictEqual(resSinToken.status, 401);

            productoModel.consultarTodos = async () => [
                { id_producto: 1, nombre: 'Hamburguesa Clásica', nombre_categoria: 'Hamburguesas', disponible: 1 }
            ];
            const resOk = await ejecutarEndpoint([verificarToken, productoController.consultar], {
                headers: headerAuth
            });
            assert.strictEqual(resOk.status, 200);
            assert.strictEqual(resOk.body.length, 1);
        });

        testFn('POST /agregarProducto — Debe rechazar sin token (401) y agregar producto con imagen y token válido (200)', async () => {
            const nuevoProd = {
                id_categoria: 1,
                nombre: 'Perro Caliente',
                descripcion: 'Con todo',
                precio: 14000,
                disponible: 1
            };

            const resSinToken = await ejecutarEndpoint([verificarToken, productoController.agregar], {
                body: nuevoProd
            });
            assert.strictEqual(resSinToken.status, 401);

            let imagenRecibida = null;
            productoModel.agregar = async (id_cat, nombre, desc, precio, imagen) => {
                imagenRecibida = imagen;
                return { insertId: 5 };
            };

            const resOk = await ejecutarEndpoint([verificarToken, productoController.agregar], {
                headers: headerAuth,
                body: nuevoProd,
                file: { filename: 'perro_123.jpg' }
            });
            assert.strictEqual(resOk.status, 200);
            assert.strictEqual(resOk.body.mensaje, 'Producto agregado correctamente');
            assert.strictEqual(imagenRecibida, 'perro_123.jpg');
        });

        testFn('PUT /actualizarProducto/:id_producto — Debe rechazar sin token (401) y actualizar producto con token (200)', async () => {
            const datosProd = {
                id_categoria: 1,
                nombre: 'Perro Especial',
                descripcion: 'Con tocineta',
                precio: 17000,
                imagen: 'perro_123.jpg',
                disponible: 1
            };

            const resSinToken = await ejecutarEndpoint([verificarToken, productoController.actualizar], {
                params: { id_producto: '5' },
                body: datosProd
            });
            assert.strictEqual(resSinToken.status, 401);

            productoModel.actualizar = async () => ({ affectedRows: 1 });
            const resOk = await ejecutarEndpoint([verificarToken, productoController.actualizar], {
                headers: headerAuth,
                params: { id_producto: '5' },
                body: datosProd
            });
            assert.strictEqual(resOk.status, 200);
            assert.strictEqual(resOk.body.mensaje, 'Producto actualizado correctamente');
        });

        testFn('PUT /producto/disponible/:id_producto — Debe rechazar sin token (401) y cambiar disponibilidad con token (200)', async () => {
            const resSinToken = await ejecutarEndpoint([verificarToken, productoController.cambiarDisponibilidad], {
                params: { id_producto: '5' },
                body: { disponible: 0 }
            });
            assert.strictEqual(resSinToken.status, 401);

            productoModel.cambiarDisponibilidad = async () => ({ affectedRows: 1 });
            const resOk = await ejecutarEndpoint([verificarToken, productoController.cambiarDisponibilidad], {
                headers: headerAuth,
                params: { id_producto: '5' },
                body: { disponible: 0 }
            });
            assert.strictEqual(resOk.status, 200);
            assert.strictEqual(resOk.body.mensaje, 'Estado actualizado correctamente');
        });

        testFn('Recetas (/producto-insumos) — Debe proteger consulta, adición y eliminación de insumos por producto con token JWT', async () => {
            // 1. GET /producto-insumos/:id_producto
            const resGetSinToken = await ejecutarEndpoint([verificarToken, productoController.consultarInsumos], {
                params: { id_producto: '5' }
            });
            assert.strictEqual(resGetSinToken.status, 401);

            productoModel.consultarInsumos = async () => [
                { id_producto: 5, id_insumo: 1, nombre_insumo: 'Salchicha', cantidad_requerida: 1 }
            ];
            const resGetOk = await ejecutarEndpoint([verificarToken, productoController.consultarInsumos], {
                headers: headerAuth,
                params: { id_producto: '5' }
            });
            assert.strictEqual(resGetOk.status, 200);
            assert.strictEqual(resGetOk.body[0].nombre_insumo, 'Salchicha');

            // 2. POST /producto-insumos/agregar
            const resAddSinToken = await ejecutarEndpoint([verificarToken, productoController.agregarInsumo], {
                body: { id_producto: 5, id_insumo: 2, cantidad_requerida: 2 }
            });
            assert.strictEqual(resAddSinToken.status, 401);

            productoModel.agregarInsumo = async () => ({ insertId: 1 });
            const resAddOk = await ejecutarEndpoint([verificarToken, productoController.agregarInsumo], {
                headers: headerAuth,
                body: { id_producto: 5, id_insumo: 2, cantidad_requerida: 2 }
            });
            assert.strictEqual(resAddOk.status, 200);
            assert.strictEqual(resAddOk.body.mensaje, 'Insumo agregado');

            // 3. DELETE /producto-insumos/eliminar
            const resDelSinToken = await ejecutarEndpoint([verificarToken, productoController.eliminarInsumo], {
                body: { id_producto: 5, id_insumo: 2 }
            });
            assert.strictEqual(resDelSinToken.status, 401);

            productoModel.eliminarInsumo = async () => ({ affectedRows: 1 });
            const resDelOk = await ejecutarEndpoint([verificarToken, productoController.eliminarInsumo], {
                headers: headerAuth,
                body: { id_producto: 5, id_insumo: 2 }
            });
            assert.strictEqual(resDelOk.status, 200);
            assert.strictEqual(resDelOk.body.mensaje, 'Insumo eliminado');
        });
    });

    /* ══════════════════════════════════════════════════════════════════════
     *  7. MÓDULO DE CLIENTES, PEDIDOS, RASTREO Y FACTURACIÓN
     * ══════════════════════════════════════════════════════════════════════ */
    describeFn('7. Módulo de Clientes, Pedidos y Facturación (/api/auth)', () => {
        testFn('POST /clientes/agregar — Debe registrar un cliente públicamente y retornar id_cliente', async () => {
            clienteModel.agregar = async () => ({ insertId: 42 });

            const res = await ejecutarEndpoint([clienteController.agregar], {
                body: {
                    nombre: 'Carlos Pérez',
                    telefono: '3001234567',
                    direccion: 'Calle 10 #20-30',
                    correo: 'carlos@correo.com'
                }
            });

            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.id_cliente, 42);
        });

        testFn('POST /pedidos/agregar y POST /detalle/agregar — Debe crear pedido, disparar factura automática y registrar detalles', async () => {
            let facturaCreadaPara = null;
            pedidoModel.agregar = async () => ({ insertId: 101 });
            pedidoModel.crearFactura = async (id_pedido, total) => {
                facturaCreadaPara = { id_pedido, total };
                return { insertId: 1 };
            };

            const resPedido = await ejecutarEndpoint([pedidoController.agregar], {
                body: {
                    id_cliente: 42,
                    tipo_entrega: 'domicilio',
                    metodo_pago: 'efectivo',
                    total: 32000,
                    notas: 'Sin cebolla'
                }
            });

            assert.strictEqual(resPedido.status, 200);
            assert.strictEqual(resPedido.body.id_pedido, 101);
            assert.deepStrictEqual(facturaCreadaPara, { id_pedido: 101, total: 32000 });

            // Agregar detalle
            pedidoModel.agregarDetalle = async () => ({ insertId: 1 });
            const resDetalle = await ejecutarEndpoint([pedidoController.agregarDetalle], {
                body: {
                    id_pedido: 101,
                    id_producto: 1,
                    cantidad: 2,
                    precio_unitario: 16000,
                    subtotal: 32000
                }
            });
            assert.strictEqual(resDetalle.status, 200);
            assert.strictEqual(resDetalle.body.mensaje, 'Detalle registrado');
        });

        testFn('GET /pedidos/consultar/:id_pedido — Rastreo público: debe retornar 200 si existe y 404 si no existe', async () => {
            pedidoModel.consultarEstadoPublico = async () => ({ id_pedido: 101, estado: 'en preparacion' });
            const resOk = await ejecutarEndpoint([pedidoController.consultarEstadoPublico], {
                params: { id_pedido: '101' }
            });
            assert.strictEqual(resOk.status, 200);
            assert.strictEqual(resOk.body.estado, 'en preparacion');

            pedidoModel.consultarEstadoPublico = async () => null;
            const res404 = await ejecutarEndpoint([pedidoController.consultarEstadoPublico], {
                params: { id_pedido: '999' }
            });
            assert.strictEqual(res404.status, 404);
            assert.strictEqual(res404.body.mensaje, 'Pedido no encontrado');
        });

        testFn('Panel de Pedidos (/pedidos/consultar, /estado/:id, /detalle/:id) — Debe exigir token JWT en todas las rutas', async () => {
            // 1. Consultar todos los pedidos
            const resConsSinToken = await ejecutarEndpoint([verificarToken, pedidoController.consultar]);
            assert.strictEqual(resConsSinToken.status, 401);

            pedidoModel.consultarTodos = async () => [{ id_pedido: 101, nombre_cliente: 'Carlos Pérez', estado: 'pendiente' }];
            const resConsOk = await ejecutarEndpoint([verificarToken, pedidoController.consultar], {
                headers: headerAuth
            });
            assert.strictEqual(resConsOk.status, 200);
            assert.strictEqual(resConsOk.body[0].id_pedido, 101);

            // 2. Cambiar estado del pedido
            const resEstSinToken = await ejecutarEndpoint([verificarToken, pedidoController.cambiarEstado], {
                params: { id: '101' },
                body: { estado: 'listo' }
            });
            assert.strictEqual(resEstSinToken.status, 401);

            pedidoModel.cambiarEstado = async () => ({ affectedRows: 1 });
            const resEstOk = await ejecutarEndpoint([verificarToken, pedidoController.cambiarEstado], {
                headers: headerAuth,
                params: { id: '101' },
                body: { estado: 'listo' }
            });
            assert.strictEqual(resEstOk.status, 200);
            assert.strictEqual(resEstOk.body.mensaje, 'Estado actualizado');

            // 3. Ver detalle completo del pedido
            const resDetSinToken = await ejecutarEndpoint([verificarToken, pedidoController.verDetalle], {
                params: { id: '101' }
            });
            assert.strictEqual(resDetSinToken.status, 401);

            pedidoModel.verDetalle = async () => ({
                pedido: { id_pedido: 101, nombre_cliente: 'Carlos Pérez', total: 32000 },
                detalle: [{ nombre_producto: 'Hamburguesa Clásica', cantidad: 2, subtotal: 32000 }]
            });
            const resDetOk = await ejecutarEndpoint([verificarToken, pedidoController.verDetalle], {
                headers: headerAuth,
                params: { id: '101' }
            });
            assert.strictEqual(resDetOk.status, 200);
            assert.strictEqual(resDetOk.body.pedido.id_pedido, 101);
            assert.strictEqual(resDetOk.body.detalle.length, 1);
        });

        testFn('Módulo de Facturación (/facturas/consultar y /facturas/ver/:id) — Debe rechazar sin token (401) y responder con token (200)', async () => {
            // 1. Listar facturas
            const resListSinToken = await ejecutarEndpoint([verificarToken, pedidoController.consultarFacturas]);
            assert.strictEqual(resListSinToken.status, 401);

            pedidoModel.consultarFacturas = async () => [
                { id_factura: 1, numero_factura: 'FAC-1001', nombre_cliente: 'Carlos Pérez', total: 32000 }
            ];
            const resListOk = await ejecutarEndpoint([verificarToken, pedidoController.consultarFacturas], {
                headers: headerAuth
            });
            assert.strictEqual(resListOk.status, 200);
            assert.strictEqual(resListOk.body[0].numero_factura, 'FAC-1001');

            // 2. Ver detalle de factura
            const resVerSinToken = await ejecutarEndpoint([verificarToken, pedidoController.verFactura], {
                params: { id: '1' }
            });
            assert.strictEqual(resVerSinToken.status, 401);

            pedidoModel.verFactura = async () => ({
                factura: { id_factura: 1, numero_factura: 'FAC-1001', subtotal: 26890.76, impuesto: 5109.24, total: 32000 },
                detalle: [{ nombre_producto: 'Hamburguesa Clásica', cantidad: 2, subtotal: 32000 }]
            });
            const resVerOk = await ejecutarEndpoint([verificarToken, pedidoController.verFactura], {
                headers: headerAuth,
                params: { id: '1' }
            });
            assert.strictEqual(resVerOk.status, 200);
            assert.strictEqual(resVerOk.body.factura.numero_factura, 'FAC-1001');
        });
    });

    /* ══════════════════════════════════════════════════════════════════════
     *  8. MÓDULO DE CONFIGURACIÓN Y CAMBIO DE CONTRASEÑA
     * ══════════════════════════════════════════════════════════════════════ */
    describeFn('8. Módulo de Configuración del Negocio (/api/auth/configuracion)', () => {
        testFn('GET /configuracion/consultar — Debe retornar la configuración públicamente para el footer', async () => {
            configuracionModel.consultar = async () => ({
                nombre_negocio: 'Antojitos',
                nit: '900123456-7',
                telefono: '3000000000',
                direccion: 'Calle Principal #1-23'
            });

            const res = await ejecutarEndpoint([configuracionController.consultar]);
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.nombre_negocio, 'Antojitos');
        });

        testFn('PUT /configuracion/actualizar — Debe rechazar sin token (401) y actualizar datos con token válido (200)', async () => {
            const datosConfig = {
                nombre_negocio: 'Antojitos Gourmet',
                nit: '900123456-7',
                telefono: '3101112233',
                direccion: 'Av. Siempre Viva 742',
                horario_apertura: '12:00',
                horario_cierre: '23:00',
                dias_atencion: 'Lunes a Domingo'
            };

            const resSinToken = await ejecutarEndpoint([verificarToken, configuracionController.actualizar], {
                body: datosConfig
            });
            assert.strictEqual(resSinToken.status, 401);

            configuracionModel.actualizar = async () => ({ affectedRows: 1 });
            const resOk = await ejecutarEndpoint([verificarToken, configuracionController.actualizar], {
                headers: headerAuth,
                body: datosConfig
            });
            assert.strictEqual(resOk.status, 200);
            assert.strictEqual(resOk.body.mensaje, 'Configuración actualizada correctamente');
        });

        testFn('PUT /configuracion/password — Debe rechazar sin token (401), validar contraseña actual (401) y actualizar contraseña (200)', async () => {
            // 1. Sin token
            const resSinToken = await ejecutarEndpoint([verificarToken, configuracionController.cambiarPassword], {
                body: { password_actual: 'admin123', password_nueva: 'nuevaClave123' }
            });
            assert.strictEqual(resSinToken.status, 401);

            // 2. Contraseña actual incorrecta
            const hashActual = await bcrypt.hash('admin123', 10);
            usuarioModel.buscarPorId = async () => [{ id_usuario: 1, contrasena: hashActual }];

            const resPassIncorrecta = await ejecutarEndpoint([verificarToken, configuracionController.cambiarPassword], {
                headers: headerAuth,
                body: { password_actual: 'equivocada', password_nueva: 'nuevaClave123' }
            });
            assert.strictEqual(resPassIncorrecta.status, 401);
            assert.strictEqual(resPassIncorrecta.body.error, 'Contraseña actual incorrecta');

            // 3. Cambio de contraseña exitoso
            usuarioModel.actualizarContrasena = async () => ({ affectedRows: 1 });
            const resOk = await ejecutarEndpoint([verificarToken, configuracionController.cambiarPassword], {
                headers: headerAuth,
                body: { password_actual: 'admin123', password_nueva: 'nuevaClave123' }
            });
            assert.strictEqual(resOk.status, 200);
            assert.ok(resOk.body.mensaje.includes('Contraseña actualizada correctamente'));
        });
    });

    /* ══════════════════════════════════════════════════════════════════════
     *  9. PRUEBAS DE LA CAPA DAO Y REGLAS DE DOMINIO EN MODELOS
     * ══════════════════════════════════════════════════════════════════════ */
    describeFn('9. Capa DAO y Reglas de Negocio en Modelos', () => {
        testFn('pedidoModel.crearFactura — Debe calcular subtotal e IVA (19%) correctamente y delegar a pedidoDAO', async () => {
            pedidoModel.crearFactura = crearFacturaReal;

            let argumentosDAO = null;
            pedidoDAO.crearFactura = async (...args) => {
                argumentosDAO = args;
                return { insertId: 77 };
            };

            const total = 11900; // Con IVA 19%: subtotal = 10000.00, impuesto = 1900.00
            await pedidoModel.crearFactura(55, total);

            assert.ok(argumentosDAO, 'Debe invocar pedidoDAO.crearFactura');
            assert.strictEqual(argumentosDAO[0], 55); // id_pedido
            assert.ok(String(argumentosDAO[1]).startsWith('FAC-')); // numero_factura
            assert.ok(argumentosDAO[2] instanceof Date); // fecha_emision
            assert.strictEqual(argumentosDAO[3], '10000.00'); // subtotal
            assert.strictEqual(argumentosDAO[4], '1900.00'); // impuesto
            assert.strictEqual(argumentosDAO[5], 11900); // total
            assert.strictEqual(argumentosDAO[6], 'emitida'); // estado
        });

        testFn('clienteModel.agregar — Debe generar fecha_registro automática y delegar a clienteDAO', async () => {
            clienteModel.agregar = agregarClienteReal;

            let argsRecibidos = null;
            clienteDAO.agregar = async (...args) => {
                argsRecibidos = args;
                return { insertId: 88 };
            };

            await clienteModel.agregar('Laura Gómez', '3150001122', 'Cra 5 #10-20', 'laura@mail.com');

            assert.strictEqual(argsRecibidos[0], 'Laura Gómez');
            assert.strictEqual(argsRecibidos[1], '3150001122');
            assert.strictEqual(argsRecibidos[2], 'Cra 5 #10-20');
            assert.strictEqual(argsRecibidos[3], 'laura@mail.com');
            assert.ok(argsRecibidos[4] instanceof Date, 'Debe incluir instancia Date en fecha_registro');
        });
    });

    /* ══════════════════════════════════════════════════════════════════════
     *  10. CONTROL DE PERMISOS DE ADMINISTRADOR (verificarAdmin)
     * ══════════════════════════════════════════════════════════════════════ */
    describeFn('10. Permisos de Administrador (solo lectura para otros roles)', () => {
        testFn('Rol Trabajador — Puede visualizar (GET) insumos, productos y categorías (200)', async () => {
            const tokenTrabajador = jwt.sign(
                { id: 2, rol: 'Trabajador' },
                process.env.JWT_SECRET,
                { expiresIn: '1h' }
            );
            const headerTrabajador = { authorization: `Bearer ${tokenTrabajador}` };

            insumoModel.consultarTodos = async () => [{ id_insumo: 1, nombre: 'Queso' }];
            productoModel.consultarTodos = async () => [{ id_producto: 1, nombre: 'Hamburguesa' }];
            categoriaModel.consultarTodas = async () => [{ id_categoria: 1, nombre: 'Comidas' }];

            const resInsumos = await ejecutarEndpoint([verificarToken, insumoController.consultar], { headers: headerTrabajador });
            const resProductos = await ejecutarEndpoint([verificarToken, productoController.consultar], { headers: headerTrabajador });
            const resCategorias = await ejecutarEndpoint([verificarToken, categoriaController.consultar], { headers: headerTrabajador });

            assert.strictEqual(resInsumos.status, 200);
            assert.strictEqual(resProductos.status, 200);
            assert.strictEqual(resCategorias.status, 200);
        });

        testFn('Rol Trabajador — Debe ser bloqueado con 403 al intentar agregar, modificar o eliminar en insumos, productos, categorías y configuración', async () => {
            const tokenTrabajador = jwt.sign(
                { id: 2, rol: 'Trabajador' },
                process.env.JWT_SECRET,
                { expiresIn: '1h' }
            );
            const headerTrabajador = { authorization: `Bearer ${tokenTrabajador}` };

            const resAddInsumo = await ejecutarEndpoint([verificarToken, verificarAdmin, insumoController.agregar], {
                headers: headerTrabajador,
                body: { nombre: 'Sal', unidad: 'kg', cantidad: 5, stock: 1 }
            });
            const resDelInsumo = await ejecutarEndpoint([verificarToken, verificarAdmin, insumoController.eliminar], {
                headers: headerTrabajador,
                params: { id_insumo: '1' }
            });
            const resEntradaInv = await ejecutarEndpoint([verificarToken, verificarAdmin, inventarioController.registrarEntrada], {
                headers: headerTrabajador,
                body: { id_insumo: 1, cantidad: 5, motivo: 'Prueba' }
            });
            const resAddProd = await ejecutarEndpoint([verificarToken, verificarAdmin, productoController.agregar], {
                headers: headerTrabajador,
                body: { id_categoria: 1, nombre: 'Arepa', descripcion: 'Queso', precio: 5000, disponible: 1 }
            });
            const resEditCat = await ejecutarEndpoint([verificarToken, verificarAdmin, categoriaController.actualizar], {
                headers: headerTrabajador,
                params: { id_categoria: '1' },
                body: { nombre: 'Nueva', descripcion: 'Desc', estado: 'activa' }
            });
            const resEditConfig = await ejecutarEndpoint([verificarToken, verificarAdmin, configuracionController.actualizar], {
                headers: headerTrabajador,
                body: { nombre_negocio: 'Otro' }
            });

            for (const res of [resAddInsumo, resDelInsumo, resEntradaInv, resAddProd, resEditCat, resEditConfig]) {
                assert.strictEqual(res.status, 403);
                assert.ok(res.body.error.includes('Administrador'));
            }
        });

        testFn('Rol Administrador — Debe pasar verificarAdmin correctamente y ejecutar modificaciones (200)', async () => {
            const tokenAdmin = jwt.sign(
                { id: 1, rol: 'Administrador' },
                process.env.JWT_SECRET,
                { expiresIn: '1h' }
            );
            const headerAdmin = { authorization: `Bearer ${tokenAdmin}` };

            insumoModel.agregar = async () => ({ insertId: 1 });
            configuracionModel.actualizar = async () => ({ affectedRows: 1 });

            const resInsumo = await ejecutarEndpoint([verificarToken, verificarAdmin, insumoController.agregar], {
                headers: headerAdmin,
                body: { nombre: 'Sal', unidad: 'kg', cantidad: 5, stock: 1 }
            });
            const resConfig = await ejecutarEndpoint([verificarToken, verificarAdmin, configuracionController.actualizar], {
                headers: headerAdmin,
                body: { nombre_negocio: 'Antojitos' }
            });

            assert.strictEqual(resInsumo.status, 200);
            assert.strictEqual(resConfig.status, 200);
        });
    });
});
