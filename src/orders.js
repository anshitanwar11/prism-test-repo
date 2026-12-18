for (const id of orderIds) {
  const order = db.query('SELECT * FROM orders WHERE id = ?', [id]);
  results.push(order);
}
