import express from "express";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middlewares
app.use(cors({
    origin: "http://localhost:3000",
}));

app.use(express.json());

// Test API
app.get("/api/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "DukaanDesk backend is running!",
    });
});

// Start server
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});