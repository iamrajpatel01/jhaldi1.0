import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class DocsAuthMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    if (req.path.includes('/api/docs') && process.env.NODE_ENV === 'production') {
      // Extract Basic Auth credentials
      const b64auth = (req.headers.authorization || '').split(' ')[1] || '';
      const [login, password] = Buffer.from(b64auth, 'base64').toString().split(':');
      
      // We'll use 'admin' as the username and DOCS_TOKEN as the password
      const expectedUsername = 'admin';
      const expectedPassword = process.env.DOCS_TOKEN || 'your-secret-key';
      
      if (login && password && login === expectedUsername && password === expectedPassword) {
        return next();
      }

      // Trigger the browser's native Basic Auth pop-up
      res.set('WWW-Authenticate', 'Basic realm="Restricted Documentation"');
      return res.status(401).send('Authentication required.');
    }
    
    next();
  }
}
