const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

app.get('/', (req, res) => res.send('API Marketplace funcionando'));

app.post('/api/auth/registro', async (req, res) => {
  const { nombre, email, password, palabraSecreta } = req.body;
  try {
    const r = await pool.query(
      'INSERT INTO usuarios (nombre, email, password, palabra_secreta) VALUES ($1, $2, $3, $4) RETURNING id, nombre, email',
      [nombre, email, password, palabraSecreta || '']
    );
    res.json({ mensaje: 'Registrado', token: 'token-' + r.rows[0].id, usuario: r.rows[0] });
  } catch (e) {
    console.error(e);
    res.status(400).json({ error: e.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    const r = await pool.query(
      'SELECT id, nombre, email FROM usuarios WHERE email = $1 AND password = $2',
      [email, password]
    );
    if (r.rows.length === 0) return res.status(401).json({ error: 'Credenciales incorrectas' });
    res.json({ mensaje: 'Bienvenido', token: 'token-' + r.rows[0].id, usuario: r.rows[0] });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/auth/recuperar', async (req, res) => {
  const { email, palabraSecreta, nuevaPassword } = req.body;
  try {
    const r = await pool.query(
      'UPDATE usuarios SET password = $1 WHERE email = $2 AND LOWER(TRIM(palabra_secreta)) = LOWER(TRIM($3)) RETURNING id',
      [nuevaPassword, email, palabraSecreta]
    );
    if (r.rows.length === 0) return res.status(400).json({ error: 'Datos incorrectos' });
    res.json({ mensaje: 'Contraseña actualizada' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/productos', async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT id, titulo, precio::float, descripcion, telefono,
             imagen_url AS "imagenUrl", latitud, longitud,
             COALESCE(puntos_entrega, '[]') AS "puntosEntrega",
             disponible,
             COALESCE(vendedor_id, 0) AS "vendedorId",
             COALESCE(comprador_id, 0) AS "compradorId",
             COALESCE(comprador_nombre, '') AS "compradorNombre",
             COALESCE(entregado_vendedor, FALSE) AS "entregadoVendedor",
             COALESCE(recibido_comprador, FALSE) AS "recibidoComprador"
      FROM productos ORDER BY id DESC
    `);
    res.json(r.rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/productos', async (req, res) => {
  const { titulo, precio, descripcion, telefono, imagenUrl, latitud, longitud, puntosEntrega, vendedorId } = req.body;
  try {
    const r = await pool.query(`
      INSERT INTO productos (titulo, precio, descripcion, telefono, imagen_url, latitud, longitud, puntos_entrega, disponible, vendedor_id, comprador_id, comprador_nombre, entregado_vendedor, recibido_comprador)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9,0,'',FALSE,FALSE)
      RETURNING id, titulo, precio::float, descripcion, telefono, imagen_url AS "imagenUrl",
                latitud, longitud, puntos_entrega AS "puntosEntrega", disponible,
                COALESCE(vendedor_id, 0) AS "vendedorId", COALESCE(comprador_id, 0) AS "compradorId",
                comprador_nombre AS "compradorNombre", entregado_vendedor AS "entregadoVendedor",
                recibido_comprador AS "recibidoComprador"
    `, [titulo, precio, descripcion, telefono, imagenUrl || '', latitud || 0, longitud || 0, puntosEntrega || '[]', vendedorId || 0]);
    res.json(r.rows[0]);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/productos/:id/comprar', async (req, res) => {
  const { compradorId, compradorNombre } = req.body;
  try {
    const r = await pool.query(`
      UPDATE productos
      SET disponible = FALSE, comprador_id = $1, comprador_nombre = $2,
          entregado_vendedor = FALSE, recibido_comprador = FALSE
      WHERE id = $3 AND disponible = TRUE
      RETURNING id
    `, [compradorId, compradorNombre || 'Comprador', req.params.id]);
    if (r.rows.length === 0) return res.status(400).json({ error: 'Ya no disponible' });
    res.json({ mensaje: 'Compra registrada' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/productos/:id/confirmar-entrega', async (req, res) => {
  const { rol } = req.body;
  const campo = rol === 'vendedor' ? 'entregado_vendedor' : 'recibido_comprador';
  try {
    const r = await pool.query(
      `UPDATE productos SET ${campo} = TRUE WHERE id = $1 RETURNING entregado_vendedor, recibido_comprador`,
      [req.params.id]
    );
    if (r.rows.length > 0 && r.rows[0].entregado_vendedor && r.rows[0].recibido_comprador) {
      await pool.query('DELETE FROM productos WHERE id = $1', [req.params.id]);
      return res.json({ mensaje: 'Entrega completada y publicación eliminada', eliminado: true });
    }
    res.json({ mensaje: 'Confirmación guardada', eliminado: false });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/productos/:id/estado', async (req, res) => {
  const { disponible } = req.body;
  try {
    await pool.query(`
      UPDATE productos
      SET disponible = $1,
          comprador_id = CASE WHEN $1 = TRUE THEN 0 ELSE comprador_id END,
          comprador_nombre = CASE WHEN $1 = TRUE THEN '' ELSE comprador_nombre END,
          entregado_vendedor = FALSE,
          recibido_comprador = FALSE
      WHERE id = $2
    `, [disponible, req.params.id]);
    res.json({ mensaje: 'Estado actualizado' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/productos/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM productos WHERE id = $1', [req.params.id]);
    res.json(true);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.listen(process.env.PORT || 3000, () => console.log('API lista'));
