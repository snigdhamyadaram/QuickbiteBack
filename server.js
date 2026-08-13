const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'data.json');
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const seed = {
  users: [
    { id: 1, name: 'Campus Student', email: 'student@quickbite.edu', role: 'student', points: 120 },
    { id: 2, name: 'Canteen Manager', email: 'manager@quickbite.edu', role: 'admin', points: 0 }
  ],
  carts: {}, orders: [], nextOrderId: 1001,
  products: [
    { id: 1, name: 'Masala Dosa', category: 'Breakfast', price: 65, description: 'Crisp dosa, spiced potatoes and chutneys.', available: true, veg: true, prepTime: 8, emoji: '🥞', color: '#ffda9c', popular: true },
    { id: 2, name: 'Paneer Tikka Bowl', category: 'Bowls', price: 145, description: 'Smoky paneer, herbed rice and salad.', available: true, veg: true, prepTime: 12, emoji: '🥗', color: '#d7eed5', popular: true },
    { id: 3, name: 'Classic Veg Burger', category: 'Snacks', price: 85, description: 'Crunchy patty, fresh lettuce and sauce.', available: true, veg: true, prepTime: 10, emoji: '🍔', color: '#ffd1ba', popular: false },
    { id: 4, name: 'Chilli Garlic Noodles', category: 'Mains', price: 110, description: 'Wok-tossed noodles with vegetables.', available: true, veg: true, prepTime: 11, emoji: '🍜', color: '#f7d5b4', popular: true },
    { id: 5, name: 'Cold Coffee', category: 'Beverages', price: 55, description: 'Creamy iced coffee topped with cocoa.', available: true, veg: true, prepTime: 4, emoji: '🥤', color: '#d5bdab', popular: false },
    { id: 6, name: 'Chocolate Brownie', category: 'Desserts', price: 60, description: 'Warm fudgy brownie with chocolate drizzle.', available: false, veg: true, prepTime: 5, emoji: '🍫', color: '#e8d2b7', popular: false }
  ]
};

function db() {
  if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2));
  const data = JSON.parse(fs.readFileSync(DB_FILE));
  data.users ||= seed.users; data.carts ||= {}; data.orders ||= []; data.products ||= seed.products; data.nextOrderId ||= 1001;
  data.users = seed.users.map(user => ({ ...user, ...(data.users.find(item => item.id === user.id) || {}) }));
  data.products = data.products.map(product => ({ ...(seed.products.find(item => item.id === product.id) || {}), ...product }));
  return data;
}
function save(data) { fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2)); }
function adminOnly(req, res, next) {
  if (req.header('x-role') !== 'admin') return res.status(403).json({ message: 'Admin access required' });
  next();
}
function getOrder(data, id) { return data.orders.find(order => order.id === Number(id)); }

app.get('/api/health', (_, res) => res.json({ status: 'ok', service: 'QuickBite API', time: new Date().toISOString() }));
app.get('/api/users/:id', (req, res) => {
  const user = db().users.find(item => item.id === Number(req.params.id));
  user ? res.json(user) : res.sendStatus(404);
});

app.get('/api/products', (req, res) => {
  const { category, search, available } = req.query;
  let items = db().products;
  if (category && category !== 'All') items = items.filter(item => item.category === category);
  if (search) items = items.filter(item => `${item.name} ${item.description}`.toLowerCase().includes(search.toLowerCase()));
  if (available === 'true') items = items.filter(item => item.available);
  res.json(items);
});
app.post('/api/products', adminOnly, (req, res) => {
  const data = db(); const product = { id: Date.now(), available: true, prepTime: 10, veg: true, ...req.body };
  data.products.push(product); save(data); res.status(201).json(product);
});
app.patch('/api/products/:id', adminOnly, (req, res) => {
  const data = db(); const product = data.products.find(item => item.id === Number(req.params.id));
  if (!product) return res.sendStatus(404); Object.assign(product, req.body); save(data); res.json(product);
});
app.delete('/api/products/:id', adminOnly, (req, res) => {
  const data = db(); data.products = data.products.filter(item => item.id !== Number(req.params.id)); save(data); res.sendStatus(204);
});

app.get('/api/carts/:userId', (req, res) => res.json(db().carts[req.params.userId] || { userId: Number(req.params.userId), items: [] }));
app.put('/api/carts/:userId', (req, res) => {
  const data = db(); data.carts[req.params.userId] = { userId: Number(req.params.userId), items: req.body.items || [], updatedAt: new Date().toISOString() };
  save(data); res.json(data.carts[req.params.userId]);
});

app.get('/api/orders', (req, res) => {
  const userId = req.query.userId; const orders = db().orders;
  res.json(userId ? orders.filter(order => order.userId === Number(userId)) : orders);
});
app.get('/api/orders/:id', (req, res) => { const order = getOrder(db(), req.params.id); order ? res.json(order) : res.sendStatus(404); });
app.post('/api/orders', (req, res) => {
  const data = db(); const { items = [], paymentMethod = 'Pay at counter', promoCode = '' } = req.body;
  if (!items.length) return res.status(400).json({ message: 'Order must contain items' });
  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const discount = promoCode.toUpperCase() === 'BITE20' ? Math.min(20, subtotal) : 0;
  const order = { id: data.nextOrderId++, userId: 1, customer: 'Campus Student', items, subtotal, discount, total: subtotal - discount, paymentMethod, pickupSlot: req.body.pickupSlot || 'ASAP', status: 'Preparing', createdAt: new Date().toISOString() };
  data.orders.unshift(order); const student = data.users.find(user => user.id === 1); if (student) student.points = (student.points || 0) + Math.floor(order.total / 10);
  save(data); res.status(201).json(order);
});
app.patch('/api/orders/:id', adminOnly, (req, res) => {
  const data = db(); const order = getOrder(data, req.params.id); if (!order) return res.sendStatus(404);
  Object.assign(order, req.body, { updatedAt: new Date().toISOString() }); save(data); res.json(order);
});

app.get('/api/admin/analytics', adminOnly, (_, res) => {
  const data = db(); const orders = data.orders; const revenue = orders.reduce((sum, order) => sum + (order.total || 0), 0);
  const popular = Object.values(orders.flatMap(order => order.items || []).reduce((map, item) => { map[item.name] = (map[item.name] || 0) + item.qty; return map; }, {})).length;
  res.json({ totalOrders: orders.length, revenue, activeOrders: orders.filter(order => !['Collected', 'Cancelled'].includes(order.status)).length, menuItems: data.products.filter(item => item.available).length, distinctItemsSold: popular });
});

app.get('*', (_, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.listen(PORT, () => console.log(`QuickBite on ${PORT}`));
