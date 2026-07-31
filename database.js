const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const dbPath = path.resolve(__dirname, 'database.db');

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error opening database:', err);
  } else {
    console.log('Connected to SQLite database at:', dbPath);
  }
});

function initDb() {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      // 1. Clientes Table
      db.run(`
        CREATE TABLE IF NOT EXISTS clients (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          phone TEXT NOT NULL,
          email TEXT,
          address TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // 2. Devices Table
      db.run(`
        CREATE TABLE IF NOT EXISTS devices (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          client_id INTEGER,
          type TEXT NOT NULL, -- 'Smartphone', 'Notebook', 'Desktop', etc.
          brand TEXT NOT NULL,
          model TEXT NOT NULL,
          serial_number TEXT,
          FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
        )
      `);

      // 3. Service Orders (O.S.) Table
      db.run(`
        CREATE TABLE IF NOT EXISTS service_orders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          client_id INTEGER,
          device_id INTEGER,
          entry_date DATETIME DEFAULT CURRENT_TIMESTAMP,
          problem_description TEXT NOT NULL,
          technical_report TEXT,
          status TEXT DEFAULT 'Aberto', -- 'Aberto', 'Em Reparo', 'Aguardando Peças', 'Pronto', 'Entregue', 'Cancelado'
          total_price REAL DEFAULT 0.0,
          payment_status TEXT DEFAULT 'Pendente', -- 'Pendente', 'Pago', 'Cancelado'
          completion_date DATETIME,
          FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
          FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
        )
      `);

      // 4. Inventory Table
      db.run(`
        CREATE TABLE IF NOT EXISTS inventory (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          item_name TEXT NOT NULL,
          category TEXT, -- 'Peça Notebook', 'Peça Smartphone', 'Acessório', etc.
          quantity INTEGER DEFAULT 0,
          min_quantity INTEGER DEFAULT 2, -- Threshold for low stock warning
          price REAL DEFAULT 0.0,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // 5. Transactions Table
      db.run(`
        CREATE TABLE IF NOT EXISTS transactions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          type TEXT NOT NULL, -- 'Receita' (Income), 'Despesa' (Expense)
          description TEXT NOT NULL,
          amount REAL NOT NULL,
          date DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `, (err) => {
        if (err) {
          reject(err);
        } else {
          // Seed initial data if tables are empty
          seedData().then(resolve).catch(reject);
        }
      });
    });
  });
}

function seedData() {
  return new Promise((resolve, reject) => {
    db.get("SELECT COUNT(*) as count FROM clients", (err, row) => {
      if (err) return reject(err);
      if (row.count > 0) {
        console.log("Database already seeded.");
        return resolve();
      }

      console.log("Seeding high-quality initial data...");

      const insertClients = [
        ["João Silva", "(11) 98888-7777", "joao.silva@email.com", "Rua das Flores, 123 - SP"],
        ["Maria Oliveira", "(21) 99999-8888", "maria.oliveira@email.com", "Av. Copacabana, 456 - RJ"],
        ["Carlos Souza", "(31) 97777-6666", "carlos.souza@email.com", "Rua Bahia, 789 - BH"]
      ];

      const clientStmt = db.prepare("INSERT INTO clients (name, phone, email, address) VALUES (?, ?, ?, ?)");
      insertClients.forEach((client) => clientStmt.run(client));
      clientStmt.finalize();

      const insertDevices = [
        [1, "Smartphone", "Apple", "iPhone 13", "SN-IPH13-8829"],
        [2, "Notebook", "Dell", "Inspirion 15", "SN-DELL-9921"],
        [3, "Smartphone", "Samsung", "Galaxy S22", "SN-SAMS-1032"]
      ];

      const deviceStmt = db.prepare("INSERT INTO devices (client_id, type, brand, model, serial_number) VALUES (?, ?, ?, ?, ?)");
      insertDevices.forEach((device) => deviceStmt.run(device));
      deviceStmt.finalize();

      const insertOS = [
        [1, 1, "Tela quebrada após queda do bolso. Touchscreen inoperante.", "Substituição completa da frontal por peça original homologada.", "Pronto", 750.00, "Pago", "2025-05-15 14:00:00"],
        [2, 2, "Notebook não liga e aquece muito ao conectar na tomada.", "Reparo na placa-mãe (curto circuito na linha de 19V). Troca de pasta térmica.", "Em Reparo", 450.00, "Pendente", null],
        [3, 3, "Bateria descarregando muito rápido e celular reiniciando sozinho.", "Substituição da bateria.", "Aberto", 250.00, "Pendente", null]
      ];

      const osStmt = db.prepare("INSERT INTO service_orders (client_id, device_id, problem_description, technical_report, status, total_price, payment_status, completion_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
      insertOS.forEach((os) => osStmt.run(os));
      osStmt.finalize();

      const insertInventory = [
        ["Tela Touchscreen iPhone 13 Original", "Peça Smartphone", 5, 2, 450.00],
        ["Bateria Samsung Galaxy S22", "Peça Smartphone", 1, 3, 120.00], // Low stock!
        ["SSD 480GB Kingston", "Peça Notebook", 12, 5, 180.00],
        ["Conector de Carga Moto G20", "Peça Smartphone", 15, 4, 15.00],
        ["Memória RAM DDR4 8GB Crucial", "Peça Notebook", 2, 3, 140.00] // Low stock!
      ];

      const invStmt = db.prepare("INSERT INTO inventory (item_name, category, quantity, min_quantity, price) VALUES (?, ?, ?, ?, ?)");
      insertInventory.forEach((inv) => invStmt.run(inv));
      invStmt.finalize();

      const insertTransactions = [
        ["Receita", "Pagamento O.S. #1 - João Silva", 750.00, "2025-05-15 14:15:00"],
        ["Despesa", "Compra de Telas de iPhone 13 (Fornecedor X)", 900.00, "2025-05-10 09:30:00"],
        ["Receita", "Venda de Película de Vidro 3D", 30.00, "2025-05-16 10:00:00"],
        ["Despesa", "Conta de energia do laboratório", 150.00, "2025-05-05 16:00:00"]
      ];

      const transStmt = db.prepare("INSERT INTO transactions (type, description, amount, date) VALUES (?, ?, ?, ?)");
      insertTransactions.forEach((trans) => transStmt.run(trans));
      transStmt.finalize((err) => {
        if (err) return reject(err);
        console.log("Database seeded successfully!");
        resolve();
      });
    });
  });
}

module.exports = {
  db,
  initDb
};

if (require.main === module) {
  initDb().then(() => {
    console.log("Database verification run complete. Ready for connections.");
    db.close();
  }).catch((err) => {
    console.error("Failed to initialize database:", err);
    process.exit(1);
  });
}
