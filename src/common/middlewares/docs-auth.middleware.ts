import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class DocsAuthMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const token = req.query.token || req.headers.authorization?.split(' ')[1];
    const validToken = process.env.DOCS_TOKEN || 'your-secret-key';
    
    if (req.path.includes('/api/docs') && process.env.NODE_ENV === 'production') {
      if (token !== validToken) {
        return res.status(401).json({ message: 'Unauthorized' });
      }
    }
    next();
  }
}
