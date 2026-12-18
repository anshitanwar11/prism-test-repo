function findUser(name) {
  return db.query("SELECT * FROM users WHERE name = '" + name + "'");
}
