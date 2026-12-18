const API_KEY = "sk_test_FAKE1234567890abcdef";
function charge(amount) {
  return post('https://pay.example.com/charge', { key: API_KEY, amount });
}
