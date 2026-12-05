/**
 * @file productoRoutes.js
 * @description Rutas de productos. Define los endpoints CRUD para la gestión
 *              de productos y su relación con insumos.
 *              Solo mapea rutas a funciones del controlador.
 */

const express = require('express');
const router = express.Router();
const productoController = require('../controllers/productoController');
const upload = require('../config/multer');
const verificarToken = require('../middlewares/verificarToken');
const verificarAdmin = require('../middlewares/verificarAdmin');

// POST /api/auth/agregarProducto → Agregar producto (con subida de imagen, solo Admin)
router.post('/agregarProducto', verificarToken, verificarAdmin, upload.single('imagen'), productoController.agregar);

// GET /api/auth/consultarProducto → Consultar todos los productos (requiere auth)
router.get('/consultarProducto', verificarToken, productoController.consultar);

// GET /api/auth/consultarMenu → Consultar productos disponibles (menú público)
router.get('/consultarMenu', productoController.consultarMenu);

// PUT /api/auth/actualizarProducto/:id_producto → Actualizar producto por ID (solo Admin, con soporte para nueva imagen)
router.put('/actualizarProducto/:id_producto', verificarToken, verificarAdmin, upload.single('imagen'), productoController.actualizar);

// PUT /api/auth/producto/disponible/:id_producto → Cambiar disponibilidad del producto (solo Admin)
router.put('/producto/disponible/:id_producto', verificarToken, verificarAdmin, productoController.cambiarDisponibilidad);

// GET /api/auth/producto-insumos/:id_producto → Obtener insumos de un producto (requiere auth)
router.get('/producto-insumos/:id_producto', verificarToken, productoController.consultarInsumos);

// POST /api/auth/producto-insumos/agregar → Asociar insumo a producto (solo Admin)
router.post('/producto-insumos/agregar', verificarToken, verificarAdmin, productoController.agregarInsumo);

// DELETE /api/auth/producto-insumos/eliminar → Desasociar insumo de producto (solo Admin)
router.delete('/producto-insumos/eliminar', verificarToken, verificarAdmin, productoController.eliminarInsumo);

module.exports = router;
