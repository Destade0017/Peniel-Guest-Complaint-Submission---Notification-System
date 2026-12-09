import express from "express";
import helmet from "helmet";
import cors from "cors";

const app = express();

//middlewares
app.use(helmet());
app.use(cors({
    origin: process.env.CLIENT_ORIGIN
}))
app.use(express.json({
    limit: "16kb"
}));

//basic app routes
app.get("/", (req, res) => {
    res.send("API is running!!!")
})
//basic health check route
app.get("/health", (req, res) => {
    res.status(200).json({
        status: "ok",
        message: "APP is healthy and running smoothly!",
        timestamp: new Date(),
    })
})

export default app;