import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ApiResponse } from '../interfaces/response.interface';
import { safeErrorText } from '../utils/safe-error';

@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<T, ApiResponse<T>> {
  intercept(context: ExecutionContext, next: CallHandler): Observable<ApiResponse<T>> {
    // Public external API returns raw payloads (no envelope) so third-party
    // consumers get a straightforward response shape.
    const request = context.switchToHttp().getRequest();
    const url: string = request?.url || request?.raw?.url || '';
    if (url.startsWith('/api/external/')) {
      return next.handle();
    }

    return next.handle().pipe(
      map((data) => {
        // If the data is already in our response format, return as is
        if (data && typeof data === 'object' && 'statusCode' in data && 'message' in data) {
          // Many services return `{ statusCode: 500, error: error.message }`
          // instead of throwing, which skips the exception filter. Clean the
          // text here too, so a query and its values never reach the client.
          if ((data as any).statusCode !== 200) {
            const out = data as any;
            return {
              ...out,
              message: safeErrorText(out.message),
              error: typeof out.error === 'string' ? safeErrorText(out.error, 'internal_server_error') : out.error,
            };
          }
          return data;
        }

        // Otherwise, wrap in success response
        return {
          statusCode: 200,
          message: 'Success',
          error: null,
          data: data,
          code: 'success',
        };
      }),
    );
  }
}
