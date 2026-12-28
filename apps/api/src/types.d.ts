import "express-session";
declare global {
  namespace Express {
    interface Request {
      correlationId: string;
      user?: { id: string; email: string; displayName: string; role: string };
    }
  }
}
declare module "express-session" {
  interface SessionData { userId?: string; csrfToken?: string }
}
export {};
