const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

const app = express();
app.use(cors());
app.use(express.json());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

app.get('/', (req, res) => res.send('API Marketplace UTEZ funcionando'));

app.post('/api/auth/registro', async (req, res) => {
  const { nombre, email, password } = req.body;
  try {
    const r = await pool.query(
      'INSERT INTO usuarios (nombre, email, password) VALUES ($1, $2, $3) RETURNING id, nombre, email',
      [nombre, email, password]
    );
    res.json({ mensaje: 'Registrado', token: 'token-' + r.rows[0].id, usuario: r.rows[0] });
  } catch (e) {
    res.status(400).json({ error: 'El correo ya existe o datos inválidos' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  const r = await pool.query(
    'SELECT id, nombre, email FROM usuarios WHERE email = $1 AND password = $2',
    [email, password]
  );
  if (r.rows.length === 0) return res.status(401).json({ error: 'Credenciales incorrectas' });
  res.json({ mensaje: 'Bienvenido', token: 'token-' + r.rows[0].id, usuario: r.rows[0] });
});

app.get('/api/productos', async (req, res) => {
  const r = await pool.query('SELECT id, titulo, precio::float, descripcion, telefono, imagen_url AS "imagenUrl", latitud, longitud FROM productos ORDER BY id DESC');
  res.json(r.rows);
});

app.post('/api/productos', async (req, res) => {
  const { titulo, precio, descripcion, telefono, imagenUrl, latitud, longitud } = req.body;
  const r = await pool.query(
    'INSERT INTO productos (titulo, precio, descripcion, telefono, imagen_url, latitud, longitud) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, titulo, precio::float, descripcion, telefono, imagen_url AS "imagenUrl", latitud, longitud',
    [titulo, precio, descripcion, telefono, imagenUrl || '', latitud, longitud]
  );
  res.json(r.rows[0]);
});

app.delete('/api/productos/:id', async (req, res) => {
  await pool.query('DELETE FROM productos WHERE id = $1', [req.params.id]);
  res.json(true);
});

app.listen(process.env.PORT || 3000, () => console.log('API lista'));
