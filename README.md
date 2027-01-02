# KadaBot

An order bot for small shops that sell on Instagram and WhatsApp. *Kada* (കട) means "shop" in Malayalam.

A customer shares a post or types a product name. KadaBot checks the stock, takes the size and address, collects the payment and confirms the order, in Malayalam, Manglish or English.

> This repository is being built up step by step. The list below shows what is here so far.

## Planned features

- [x] Shop login, products, stock and settings (API)
- [x] Items held while a customer pays
- [x] Orders with a demo payment page
- [ ] UPI and Razorpay payments
- [x] Replies in the customer's own language, without AI
- [x] Payment reminders, and stock returned when time runs out
- [ ] Small talk, and AI for unusual questions
- [ ] Instagram and WhatsApp messaging
- [ ] Admin page for the shop owner
- [ ] Monthly subscriptions, so one server can serve many shops

## Built with

MongoDB, Express, React and Node.js (20 or newer).

## Run it on your computer

You need Node.js 20 or newer and MongoDB, either on your computer or on MongoDB Atlas.

```bash
npm run setup     # installs packages and creates server/.env with fresh secret keys
npm start         # http://localhost:4000/api/health
npm test          # needs MongoDB running; uses a separate database, kadabot_test
```

For Atlas, change `MONGO_URL` in `server/.env` before starting.
