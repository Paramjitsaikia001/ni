import express, { Application, Request, Response } from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';

import connectDB from './src/config/db';

import applicationRoutes from './src/routes/applicationRoutes';
import authRoutes from './src/routes/authRoutes';
import jobRoutes from './src/routes/jobRoutes';
import interviewRoutes from './src/routes/interviewRoutes';

import { setupInterviewSocket } from './src/sockets/interviewSocket';

dotenv.config();

const requiredEnv = ['MONGO_URI', 'JWT_SECRET', 'GOOGLE_API_KEY', 'SARVAM_API_KEY', 'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];
for (const name of requiredEnv) {
  if (!process.env[name]?.trim()) throw new Error(`Required environment variable ${name} is missing`);
}
if (process.env.NODE_ENV === 'production' && process.env.JWT_SECRET!.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters in production');
}

const app: Application = express();
const PORT = Number(process.env.PORT || 30000);
const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:5173').split(',').map((value) => value.trim()).filter(Boolean);


app.use(cors({ origin: allowedOrigins }));
app.use(express.json({ limit: '256kb' }));


// Serve generated interview audio files (questions + feedback)
app.use('/upload', express.static(path.join(process.cwd(), 'upload')));

app.use('/api/auth', authRoutes);         
app.use('/api/jobs', jobRoutes);         
app.use('/api/applications', applicationRoutes); 
app.use('/api/interview', interviewRoutes);


app.get('/api/health', (req: Request, res: Response) => {
  res.status(200).json({ 
    success: true, 
    message: 'HireGine API is running.'
  });
});

const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 1e6,
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
    credentials: true
  }
});

setupInterviewSocket(io);

connectDB().then(() => server.listen(PORT, () => {
  console.log(`
  🚀 Server is running on http://localhost:${PORT}
  📁 Resumes: http://localhost:${PORT}/uploads
  📡 WebSockets: Enabled
  🧠 AI Pipeline: Gemini 1.5 Flash Active
  `);
})).catch((error) => {
  console.error('Database startup failed:', error);
  process.exit(1);
});
