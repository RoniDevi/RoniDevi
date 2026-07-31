const express = require('express');
const cors = require('cors');
const path = require('path');
const { db, initDb } = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

// Set up Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors());

// Set up Views Engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Static assets (CSS/JS if any, but we'll use Tailwind CDN for simplicity in views)
app.use(express.static(path.join(__dirname, 'public')));

// Ensure DB is initialized before server starts or handle it inside app routes
initDb().then(() => {
  console.log('Database online and ready for web requests.');
}).catch((err) => {
  console.error('Failed to boot database:', err);
});

// Helper: Format values to BRL currency in templates
app.locals.formatCurrency = (value) => {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);
};

// ----------------------------------------------------
// 1. LANDING PAGE
// ----------------------------------------------------
app.get('/', (req, res) => {
  res.render('landing');
});

// ----------------------------------------------------
// 2. DASHBOARD
// ----------------------------------------------------
app.get('/dashboard', (req, res) => {
  // We need multiple queries for the dashboard:
  // - count clients
  // - count service orders (pending/open vs done)
  // - low stock items alert (quantity <= min_quantity)
  // - list of recent service orders
  // - financial summary (total income and total expense)

  const stats = {
    clientsCount: 0,
    osOpen: 0,
    osDone: 0,
    lowStockCount: 0,
    totalIncome: 0,
    totalExpense: 0,
    recentOS: [],
    lowStockItems: []
  };

  db.serialize(() => {
    // Clients
    db.get("SELECT COUNT(*) as count FROM clients", (err, row) => {
      if (row) stats.clientsCount = row.count;
    });

    // OS Open (Aberto, Em Reparo, Aguardando Peças)
    db.get("SELECT COUNT(*) as count FROM service_orders WHERE status IN ('Aberto', 'Em Reparo', 'Aguardando Peças')", (err, row) => {
      if (row) stats.osOpen = row.count;
    });

    // OS Done (Pronto, Entregue)
    db.get("SELECT COUNT(*) as count FROM service_orders WHERE status IN ('Pronto', 'Entregue')", (err, row) => {
      if (row) stats.osDone = row.count;
    });

    // Low stock count
    db.get("SELECT COUNT(*) as count FROM inventory WHERE quantity <= min_quantity", (err, row) => {
      if (row) stats.lowStockCount = row.count;
    });

    // Low stock items list
    db.all("SELECT * FROM inventory WHERE quantity <= min_quantity LIMIT 5", (err, rows) => {
      if (rows) stats.lowStockItems = rows;
    });

    // Financial calculations
    db.get("SELECT SUM(amount) as sum FROM transactions WHERE type = 'Receita'", (err, row) => {
      if (row && row.sum) stats.totalIncome = row.sum;
    });

    db.get("SELECT SUM(amount) as sum FROM transactions WHERE type = 'Despesa'", (err, row) => {
      if (row && row.sum) stats.totalExpense = row.sum;
    });

    // Recent OS list with Client and Device names
    db.all(`
      SELECT so.*, c.name as client_name, d.brand, d.model, d.type as device_type
      FROM service_orders so
      JOIN clients c ON so.client_id = c.id
      JOIN devices d ON so.device_id = d.id
      ORDER BY so.entry_date DESC
      LIMIT 5
    `, (err, rows) => {
      if (rows) stats.recentOS = rows;

      // Render dashboard view after all async queries in serialize block are done
      res.render('dashboard', { stats });
    });
  });
});

// ----------------------------------------------------
// 3. CLIENTES & DISPOSITIVOS
// ----------------------------------------------------
app.get('/clientes', (req, res) => {
  const searchQuery = req.query.search ? `%${req.query.search}%` : '%';
  db.all(`
    SELECT c.*, COUNT(d.id) as devices_count
    FROM clients c
    LEFT JOIN devices d ON c.id = d.client_id
    WHERE c.name LIKE ? OR c.phone LIKE ? OR c.email LIKE ?
    GROUP BY c.id
    ORDER BY c.name ASC
  `, [searchQuery, searchQuery, searchQuery], (err, clients) => {
    if (err) return res.status(500).send("Database error: " + err.message);
    res.render('clientes', { clients, search: req.query.search || '' });
  });
});

// Detalhes do Cliente com seus dispositivos
app.get('/clientes/:id', (req, res) => {
  const clientId = req.params.id;
  db.get("SELECT * FROM clients WHERE id = ?", [clientId], (err, client) => {
    if (!client) return res.status(404).send("Cliente não encontrado.");

    db.all("SELECT * FROM devices WHERE client_id = ?", [clientId], (err, devices) => {
      db.all(`
        SELECT so.*, d.brand, d.model
        FROM service_orders so
        JOIN devices d ON so.device_id = d.id
        WHERE so.client_id = ?
        ORDER BY so.entry_date DESC
      `, [clientId], (err, serviceOrders) => {
        res.render('cliente_detalhes', { client, devices, serviceOrders });
      });
    });
  });
});

// Criar Cliente
app.post('/clientes/novo', (req, res) => {
  const { name, phone, email, address, device_type, device_brand, device_model, device_serial } = req.body;

  db.run("INSERT INTO clients (name, phone, email, address) VALUES (?, ?, ?, ?)", [name, phone, email, address], function(err) {
    if (err) return res.status(500).send("Database error: " + err.message);
    const clientId = this.lastID;

    if (device_type && device_brand && device_model) {
      db.run("INSERT INTO devices (client_id, type, brand, model, serial_number) VALUES (?, ?, ?, ?, ?)", [clientId, device_type, device_brand, device_model, device_serial], (err) => {
        if (err) console.error("Error adding device:", err);
        res.redirect('/clientes');
      });
    } else {
      res.redirect('/clientes');
    }
  });
});

// Adicionar Dispositivo a Cliente Existente
app.post('/clientes/:id/dispositivos/novo', (req, res) => {
  const clientId = req.params.id;
  const { type, brand, model, serial_number } = req.body;
  db.run("INSERT INTO devices (client_id, type, brand, model, serial_number) VALUES (?, ?, ?, ?, ?)", [clientId, type, brand, model, serial_number], (err) => {
    if (err) return res.status(500).send("Database error: " + err.message);
    res.redirect(`/clientes/${clientId}`);
  });
});

// Deletar Cliente
app.post('/clientes/:id/deletar', (req, res) => {
  db.run("DELETE FROM clients WHERE id = ?", [req.params.id], (err) => {
    if (err) return res.status(500).send("Database error: " + err.message);
    res.redirect('/clientes');
  });
});

// ----------------------------------------------------
// 4. ORDENS DE SERVIÇO (O.S.)
// ----------------------------------------------------
app.get('/os', (req, res) => {
  // Get all OS with client and device names
  db.all(`
    SELECT so.*, c.name as client_name, d.brand, d.model, d.type as device_type
    FROM service_orders so
    JOIN clients c ON so.client_id = c.id
    JOIN devices d ON so.device_id = d.id
    ORDER BY so.entry_date DESC
  `, (err, serviceOrders) => {
    if (err) return res.status(500).send("Database error: " + err.message);

    // Fetch clients and devices for the "New OS" creation form
    db.all("SELECT * FROM clients ORDER BY name ASC", (err, clients) => {
      db.all("SELECT * FROM devices", (err, devices) => {
        res.render('os', { serviceOrders, clients, devices });
      });
    });
  });
});

// Criar O.S.
app.post('/os/nova', (req, res) => {
  const { client_id, device_id, problem_description, total_price, status } = req.body;

  db.run(`
    INSERT INTO service_orders (client_id, device_id, problem_description, total_price, status)
    VALUES (?, ?, ?, ?, ?)
  `, [client_id, device_id, problem_description, total_price || 0.0, status || 'Aberto'], function(err) {
    if (err) return res.status(500).send("Database error: " + err.message);
    res.redirect('/os');
  });
});

// Detalhar/Editar O.S. (para visualização e recibo)
app.get('/os/:id', (req, res) => {
  const osId = req.params.id;
  db.get(`
    SELECT so.*, c.name as client_name, c.phone as client_phone, c.email as client_email, c.address as client_address,
           d.brand, d.model, d.type as device_type, d.serial_number as device_serial
    FROM service_orders so
    JOIN clients c ON so.client_id = c.id
    JOIN devices d ON so.device_id = d.id
    WHERE so.id = ?
  `, [osId], (err, os) => {
    if (!os) return res.status(404).send("O.S. não encontrada.");
    res.render('os_detalhes', { os });
  });
});

// Atualizar O.S. (Laudo, Status, Preço)
app.post('/os/:id/atualizar', (req, res) => {
  const osId = req.params.id;
  const { status, technical_report, total_price, payment_status } = req.body;

  // Set completion_date if status is Pronto or Entregue
  let completionClause = "";
  const params = [status, technical_report, total_price || 0.0, payment_status];

  if (status === 'Pronto' || status === 'Entregue') {
    completionClause = ", completion_date = CURRENT_TIMESTAMP";
  }

  params.push(osId);

  db.run(`
    UPDATE service_orders
    SET status = ?, technical_report = ?, total_price = ?, payment_status = ? ${completionClause}
    WHERE id = ?
  `, params, function(err) {
    if (err) return res.status(500).send("Database error: " + err.message);

    // If it's paid and was updated to Pago, log a transaction automatically
    if (payment_status === 'Pago') {
      db.get("SELECT total_price, id FROM service_orders WHERE id = ?", [osId], (err, row) => {
        if (row && row.total_price > 0) {
          const desc = `Faturamento O.S. #${row.id}`;
          // Check if transaction already exists to avoid duplication
          db.get("SELECT * FROM transactions WHERE description = ?", [desc], (err, trans) => {
            if (!trans) {
              db.run("INSERT INTO transactions (type, description, amount) VALUES ('Receita', ?, ?)", [desc, row.total_price]);
            }
          });
        }
      });
    }

    res.redirect(`/os/${osId}`);
  });
});

// Deletar O.S.
app.post('/os/:id/deletar', (req, res) => {
  db.run("DELETE FROM service_orders WHERE id = ?", [req.params.id], (err) => {
    if (err) return res.status(500).send("Database error: " + err.message);
    res.redirect('/os');
  });
});

// ----------------------------------------------------
// 5. ESTOQUE (INVENTORY)
// ----------------------------------------------------
app.get('/estoque', (req, res) => {
  db.all("SELECT * FROM inventory ORDER BY item_name ASC", (err, items) => {
    if (err) return res.status(500).send("Database error: " + err.message);
    res.render('estoque', { items });
  });
});

// Adicionar Item Estoque
app.post('/estoque/novo', (req, res) => {
  const { item_name, category, quantity, min_quantity, price } = req.body;
  db.run(`
    INSERT INTO inventory (item_name, category, quantity, min_quantity, price)
    VALUES (?, ?, ?, ?, ?)
  `, [item_name, category, quantity || 0, min_quantity || 2, price || 0.0], (err) => {
    if (err) return res.status(500).send("Database error: " + err.message);
    res.redirect('/estoque');
  });
});

// Atualizar Quantidade Estoque (Consumo ou Reabastecimento)
app.post('/estoque/:id/quantidade', (req, res) => {
  const itemId = req.params.id;
  const { quantity } = req.body;

  db.run("UPDATE inventory SET quantity = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [quantity, itemId], (err) => {
    if (err) return res.status(500).send("Database error: " + err.message);
    res.redirect('/estoque');
  });
});

// Deletar Item Estoque
app.post('/estoque/:id/deletar', (req, res) => {
  db.run("DELETE FROM inventory WHERE id = ?", [req.params.id], (err) => {
    if (err) return res.status(500).send("Database error: " + err.message);
    res.redirect('/estoque');
  });
});

// ----------------------------------------------------
// 6. FINANCEIRO (TRANSACTIONS)
// ----------------------------------------------------
app.get('/financeiro', (req, res) => {
  db.all("SELECT * FROM transactions ORDER BY date DESC", (err, transactions) => {
    if (err) return res.status(500).send("Database error: " + err.message);

    // Sum totals
    let totalIncome = 0;
    let totalExpense = 0;
    transactions.forEach(t => {
      if (t.type === 'Receita') totalIncome += t.amount;
      else totalExpense += t.amount;
    });

    const netProfit = totalIncome - totalExpense;

    res.render('financeiro', { transactions, totalIncome, totalExpense, netProfit });
  });
});

// Nova Transação Manual
app.post('/financeiro/nova', (req, res) => {
  const { type, description, amount } = req.body;
  db.run("INSERT INTO transactions (type, description, amount) VALUES (?, ?, ?)", [type, description, amount], (err) => {
    if (err) return res.status(500).send("Database error: " + err.message);
    res.redirect('/financeiro');
  });
});

// ----------------------------------------------------
// 7. SIMULADOR METAS 100K EM 6 MESES
// ----------------------------------------------------
app.get('/simulador', (req, res) => {
  // We'll pass some defaults but calculate projection on the view
  res.render('simulador_100k');
});

// Error handling page placeholder or redirect to dashboard
app.use((req, res) => {
  res.status(404).render('landing', { error: 'Página não encontrada' });
});

// Boot Server
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`FixGest SaaS running on http://localhost:${PORT}`);
  });
}

module.exports = app;
