const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const isProduction = process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('@db:');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://salon_user:salon_password@localhost:5434/autosalon_db',
  ssl: isProduction ? { rejectUnauthorized: false } : false
});

async function initDatabase() {
  try {
    const check = await pool.query(`
      SELECT EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_name = 'brands'
      );
    `);

    if (!check.rows[0].exists) {
      console.log('Таблиці не знайдено. Виконуємо db/init.sql...');
      const sql = fs.readFileSync(path.join(__dirname, 'db', 'init.sql'), 'utf8');
      await pool.query(sql);
      console.log('Базу даних успішно ініціалізовано!');
    } else {
      console.log('Підключення до бази даних встановлено. Таблиці готові.');
    }
  } catch (err) {
    console.error('Помилка ініціалізації БД:', err.message);
  }
}

// 1. Статистика для головної панелі
app.get('/api/stats', async (req, res) => {
  try {
    const stats = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM vehicles) AS total_vehicles,
        (SELECT COUNT(*) FROM vehicles WHERE status = 'В наявності') AS available_vehicles,
        (SELECT COUNT(*) FROM sales) AS total_sales,
        (SELECT COALESCE(SUM(final_price), 0) FROM sales) AS total_revenue,
        (SELECT COUNT(*) FROM clients) AS total_clients,
        (SELECT COUNT(*) FROM test_drives WHERE status = 'Заплановано') AS planned_test_drives
    `);
    res.json(stats.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Довідники для випадаючих списків
app.get('/api/lookups', async (req, res) => {
  try {
    const [brands, bodyTypes, models, clients, employees, availableVehicles] = await Promise.all([
      pool.query('SELECT brand_id, name, country FROM brands ORDER BY name'),
      pool.query('SELECT body_type_id, name FROM body_types ORDER BY name'),
      pool.query(`
        SELECT m.model_id, b.name || ' ' || m.name || ' (' || COALESCE(m.generation, '') || ')' AS full_model
        FROM models m
        JOIN brands b ON m.brand_id = b.brand_id
        ORDER BY b.name, m.name
      `),
      pool.query('SELECT client_id, full_name, tax_id FROM clients ORDER BY full_name'),
      pool.query('SELECT employee_id, full_name, position FROM employees ORDER BY full_name'),
      pool.query(`
        SELECT v.vehicle_id, b.name || ' ' || m.name || ' (' || v.manufacture_year || ', ' || v.color || ') — ' || v.vin AS label, v.price
        FROM vehicles v
        JOIN models m ON v.model_id = m.model_id
        JOIN brands b ON m.brand_id = b.brand_id
        WHERE v.status IN ('В наявності', 'Заброньовано')
        ORDER BY b.name, m.name
      `)
    ]);

    res.json({
      brands: brands.rows,
      bodyTypes: bodyTypes.rows,
      models: models.rows,
      clients: clients.rows,
      employees: employees.rows,
      availableVehicles: availableVehicles.rows
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Каталог автомобілів (пошук і фільтрація)
app.get('/api/vehicles', async (req, res) => {
  try {
    const { search, brand_id, status } = req.query;
    const params = [];
    const conditions = [];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(`(b.name ILIKE $${params.length} OR m.name ILIKE $${params.length} OR v.vin ILIKE $${params.length} OR v.color ILIKE $${params.length})`);
    }
    if (brand_id) {
      params.push(brand_id);
      conditions.push(`b.brand_id = $${params.length}`);
    }
    if (status) {
      params.push(status);
      conditions.push(`v.status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    const result = await pool.query(`
      SELECT v.vehicle_id, v.vin, b.name AS brand, m.name AS model, m.generation,
             bt.name AS body_type, m.fuel_type, m.transmission, m.engine_power_hp,
             v.manufacture_year, v.color, v.mileage_km, v.price, v.status, v.arrival_date
      FROM vehicles v
      JOIN models m ON v.model_id = m.model_id
      JOIN brands b ON m.brand_id = b.brand_id
      JOIN body_types bt ON m.body_type_id = bt.body_type_id
      ${whereClause}
      ORDER BY v.vehicle_id DESC
    `, params);

    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Додавання нового автомобіля
app.post('/api/vehicles', async (req, res) => {
  try {
    const { model_id, vin, manufacture_year, color, mileage_km, price } = req.body;
    const result = await pool.query(`
      INSERT INTO vehicles (model_id, vin, manufacture_year, color, mileage_km, price)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *
    `, [model_id, vin.toUpperCase(), manufacture_year, color, mileage_km || 0, price]);

    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Видалення автомобіля
app.delete('/api/vehicles/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM vehicles WHERE vehicle_id = $1', [req.params.id]);
    res.json({ message: 'Автомобіль видалено' });
  } catch (err) {
    res.status(400).json({ error: 'Неможливо видалити автомобіль, оскільки він фігурує в договорах або тест-драйвах.' });
  }
});

// 4. Продажі (договори)
app.get('/api/sales', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT s.sale_id, s.contract_number, s.sale_date, s.final_price, s.payment_method, s.warranty_months,
             b.name || ' ' || m.name AS car_name, v.vin,
             c.full_name AS client_name, e.full_name AS employee_name
      FROM sales s
      JOIN vehicles v ON s.vehicle_id = v.vehicle_id
      JOIN models m ON v.model_id = m.model_id
      JOIN brands b ON m.brand_id = b.brand_id
      JOIN clients c ON s.client_id = c.client_id
      JOIN employees e ON s.employee_id = e.employee_id
      ORDER BY s.sale_date DESC, s.sale_id DESC
    `);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Транзакційне оформлення продажу
app.post('/api/sales', async (req, res) => {
  const client = await pool.connect();
  try {
    const { contract_number, vehicle_id, client_id, employee_id, final_price, payment_method, warranty_months } = req.body;
    await client.query('BEGIN');

    const insertSale = await client.query(`
      INSERT INTO sales (contract_number, vehicle_id, client_id, employee_id, final_price, payment_method, warranty_months)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *
    `, [contract_number, vehicle_id, client_id, employee_id, final_price, payment_method, warranty_months || 36]);

    await client.query(`UPDATE vehicles SET status = 'Продано' WHERE vehicle_id = $1`, [vehicle_id]);

    await client.query('COMMIT');
    res.status(201).json(insertSale.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

// 5. Тест-драйви
app.get('/api/test-drives', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT td.test_drive_id, td.scheduled_at, td.status, td.notes,
             b.name || ' ' || m.name AS car_name, v.vin,
             c.full_name AS client_name, c.phone AS client_phone,
             e.full_name AS employee_name
      FROM test_drives td
      JOIN vehicles v ON td.vehicle_id = v.vehicle_id
      JOIN models m ON v.model_id = m.model_id
      JOIN brands b ON m.brand_id = b.brand_id
      JOIN clients c ON td.client_id = c.client_id
      JOIN employees e ON td.employee_id = e.employee_id
      ORDER BY td.scheduled_at DESC
    `);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/test-drives', async (req, res) => {
  try {
    const { vehicle_id, client_id, employee_id, scheduled_at, notes } = req.body;
    const result = await pool.query(`
      INSERT INTO test_drives (vehicle_id, client_id, employee_id, scheduled_at, notes)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `, [vehicle_id, client_id, employee_id, scheduled_at, notes || null]);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/test-drives/:id', async (req, res) => {
  try {
    const { status } = req.body;
    await pool.query('UPDATE test_drives SET status = $1 WHERE test_drive_id = $2', [status, req.params.id]);
    res.json({ message: 'Статус оновлено' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 6. Клієнти
app.get('/api/clients', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT c.*, COUNT(s.sale_id) AS purchases_count
      FROM clients c
      LEFT JOIN sales s ON c.client_id = s.client_id
      GROUP BY c.client_id
      ORDER BY c.client_id DESC
    `);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/clients', async (req, res) => {
  try {
    const { full_name, tax_id, phone, email, address } = req.body;
    const result = await pool.query(`
      INSERT INTO clients (full_name, tax_id, phone, email, address)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `, [full_name, tax_id, phone, email || null, address]);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 7. Аналітичні звіти (інформаційно-пошукові запити)
app.get('/api/reports/brands', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT b.name AS brand, b.country,
             COUNT(DISTINCT v.vehicle_id) AS total_cars,
             COUNT(DISTINCT CASE WHEN v.status = 'В наявності' THEN v.vehicle_id END) AS in_stock,
             COUNT(DISTINCT s.sale_id) AS sold_count,
             COALESCE(SUM(s.final_price), 0) AS revenue_usd
      FROM brands b
      LEFT JOIN models m ON b.brand_id = m.brand_id
      LEFT JOIN vehicles v ON m.model_id = v.model_id
      LEFT JOIN sales s ON v.vehicle_id = s.vehicle_id
      GROUP BY b.brand_id, b.name, b.country
      ORDER BY revenue_usd DESC, total_cars DESC
    `);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/reports/managers', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT e.full_name AS manager, e.position, e.commission_rate,
             COUNT(s.sale_id) AS deals_count,
             COALESCE(SUM(s.final_price), 0) AS total_sales_usd,
             ROUND(COALESCE(SUM(s.final_price), 0) * e.commission_rate / 100.0, 2) AS commission_usd
      FROM employees e
      LEFT JOIN sales s ON e.employee_id = s.employee_id
      GROUP BY e.employee_id, e.full_name, e.position, e.commission_rate
      ORDER BY total_sales_usd DESC
    `);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/reports/payments', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT payment_method,
             COUNT(sale_id) AS deals_count,
             SUM(final_price) AS total_amount_usd,
             ROUND(AVG(final_price), 2) AS avg_check_usd
      FROM sales
      GROUP BY payment_method
      ORDER BY total_amount_usd DESC
    `);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, async () => {
  console.log(`Сервер запущено на http://localhost:${PORT}`);
  await initDatabase();
});