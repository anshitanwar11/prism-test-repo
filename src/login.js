function login(phone, password) {
  const user = db.find(phone.trim());
  return user.checkPassword(password);
}
