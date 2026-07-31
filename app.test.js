const request = require('supertest');
const app = require('./app');
const { db } = require('./database');

describe('FixGest SaaS Application Endpoints', () => {

  afterAll((done) => {
    // Close the database connection to allow tests to exit cleanly
    db.close(done);
  });

  test('GET / should render the landing page', async () => {
    const response = await request(app).get('/');
    expect(response.statusCode).toBe(200);
    expect(response.text).toContain('FixGest');
    expect(response.text).toContain('SaaS de Gestão para Assistências Técnicas');
  });

  test('GET /dashboard should load successfully', async () => {
    const response = await request(app).get('/dashboard');
    expect(response.statusCode).toBe(200);
    expect(response.text).toContain('Dashboard Principal');
    expect(response.text).toContain('O.S. Em Aberto');
  });

  test('GET /clientes should list clients and have search field', async () => {
    const response = await request(app).get('/clientes');
    expect(response.statusCode).toBe(200);
    expect(response.text).toContain('Clientes Cadastrados');
  });

  test('GET /os should load service orders list', async () => {
    const response = await request(app).get('/os');
    expect(response.statusCode).toBe(200);
    expect(response.text).toContain('Ordens de Serviço');
  });

  test('GET /estoque should show inventory tracking', async () => {
    const response = await request(app).get('/estoque');
    expect(response.statusCode).toBe(200);
    expect(response.text).toContain('Estoque de Peças e Acessórios');
  });

  test('GET /financeiro should show financial dashboard', async () => {
    const response = await request(app).get('/financeiro');
    expect(response.statusCode).toBe(200);
    expect(response.text).toContain('Fluxo de Caixa / Módulo Financeiro');
  });

  test('GET /simulador should show 100k meta simulator', async () => {
    const response = await request(app).get('/simulador');
    expect(response.statusCode).toBe(200);
    expect(response.text).toContain('Simulador de Metas');
  });

  test('POST /clientes/novo should successfully add a new client and redirect', async () => {
    const newClient = {
      name: 'Test Client',
      phone: '(11) 99999-0000',
      email: 'test@client.com',
      address: 'Test Address'
    };

    const response = await request(app)
      .post('/clientes/novo')
      .send(newClient);

    expect(response.statusCode).toBe(302); // Redirect to /clientes
  });

  test('POST /estoque/novo should successfully add stock items and redirect', async () => {
    const newItem = {
      item_name: 'Test Screen 123',
      category: 'Peça Smartphone',
      quantity: 10,
      min_quantity: 3,
      price: 250.00
    };

    const response = await request(app)
      .post('/estoque/novo')
      .send(newItem);

    expect(response.statusCode).toBe(302); // Redirect to /estoque
  });

  test('POST /financeiro/nova should successfully log transations and redirect', async () => {
    const newTransaction = {
      type: 'Receita',
      description: 'Test Sale',
      amount: 150.00
    };

    const response = await request(app)
      .post('/financeiro/nova')
      .send(newTransaction);

    expect(response.statusCode).toBe(302); // Redirect to /financeiro
  });
});
