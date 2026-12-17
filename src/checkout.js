function total(items) {
  return items.map(i => i.price * i.qty).reduce((a, b) => a + b);
}
