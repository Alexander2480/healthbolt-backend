const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*", methods: ["GET", "POST"] } });

// --- MONGODB CONNECTION ---
mongoose.connect('mongodb+srv://healthbolt_admin:x24800842X@cluster0.rw4cvgj.mongodb.net/healthbolt?retryWrites=true&w=majority')
  .then(() => console.log("✅ Cloud MongoDB Connected!"))
  .catch(err => console.log("❌ MongoDB Error:", err));

// --- DATABASE SCHEMAS ---
const UserSchema = new mongoose.Schema({
    name: String, phone: { type: String, unique: true }, password: String, role: String 
});
const User = mongoose.model('User', UserSchema);

// 👇 NEW: The Job History Schema!
const JobSchema = new mongoose.Schema({
    patientId: String,
    patientName: String,
    nurseName: String,
    amount: Number,
    rating: Number,
    date: { type: Date, default: Date.now }
});
const Job = mongoose.model('Job', JobSchema);

// --- REST API ROUTES ---
app.post('/register', async (req, res) => {
    try {
        const { name, phone, password, role } = req.body;
        const existingUser = await User.findOne({ phone });
        if (existingUser) return res.status(400).json({ message: "Phone already registered" });
        const newUser = new User({ name, phone, password, role });
        await newUser.save();
        res.status(201).json({ message: "User created successfully" });
    } catch (error) { res.status(500).json({ message: "Server error" }); }
});

app.post('/login', async (req, res) => {
    try {
        const { phone, password } = req.body;
        const user = await User.findOne({ phone, password });
        if (!user) return res.status(401).json({ message: "Invalid credentials" });
        res.status(200).json({ message: "Login successful", user: { id: user._id, name: user.name, phone: user.phone, role: user.role } });
    } catch (error) { res.status(500).json({ message: "Server error" }); }
});

// 👇 NEW: Fetch Patient History
app.get('/history/patient/:id', async (req, res) => {
    const jobs = await Job.find({ patientId: req.params.id }).sort({ date: -1 });
    res.json(jobs);
});

// 👇 NEW: Fetch Nurse History
app.get('/history/nurse/:name', async (req, res) => {
    const jobs = await Job.find({ nurseName: req.params.name }).sort({ date: -1 });
    res.json(jobs);
});

// --- REAL-TIME SOCKET.IO LOGIC ---
io.on('connection', (socket) => {
    console.log(`🔌 New device connected: ${socket.id}`);

    socket.on('request_nurse', (data) => {
        const newJob = { ...data, socketId: socket.id };
        io.emit('new_job_available', newJob);
    });

    socket.on('accept_job', (data) => {
        io.to(data.patientSocketId).emit('job_accepted', { nurseName: data.nurseName, nurseSocketId: socket.id });
    });

    socket.on('nurse_location_update', (data) => {
        io.to(data.patientSocketId).emit('nurse_tracking', data.coords);
    });

    socket.on('complete_job', (data) => {
        io.to(data.patientSocketId).emit('receive_invoice', { amount: 50, nurseName: data.nurseName });
    });

    // 👇 NEW: Save the rated job to MongoDB!
    socket.on('submit_rating', async (data) => {
        const newJob = new Job({
            patientId: data.patientId,
            patientName: data.patientName,
            nurseName: data.nurseName,
            amount: data.amount,
            rating: data.rating
        });
        await newJob.save();
        console.log(`⭐ Saved job! ${data.nurseName} rated ${data.rating} stars.`);
    });

    socket.on('disconnect', () => { console.log(`❌ Device disconnected: ${socket.id}`); });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, '0.0.0.0', () => { 
    console.log(`🚀 Server running on port ${PORT}`); });