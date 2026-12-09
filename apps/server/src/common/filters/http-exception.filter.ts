import {
 ExceptionFilter,
 Catch,
 ArgumentsHost,
 HttpException,
 HttpStatus,
 Logger,
} from '@nestjs/common';
import { FastifyRequest, FastifyReply } from 'fastify';
import { ErrorResponse } from '../interfaces/response.interface';
import { GENERIC_ERROR_MESSAGE, looksInternal, safeErrorText } from '../utils/safe-error';

/**
 * Catches everything, not only HttpException. Anything else (a raw driver
 * error, a TypeError) used to reach Nest's default handler; now it becomes a
 * plain 500 envelope and the detail stays in the log.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
 private readonly logger = new Logger(HttpExceptionFilter.name);

 catch(rawException: unknown, host: ArgumentsHost) {
   const ctx = host.switchToHttp();
   const response = ctx.getResponse<FastifyReply>();
   const request = ctx.getRequest<FastifyRequest>();

   if (!(rawException instanceof HttpException)) {
     const err = rawException as any;
     // Fastify's own errors (body too large, bad JSON) carry a 4xx statusCode
     // and a safe message; keep both.
     const clientStatus =
       typeof err?.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 500
         ? err.statusCode
         : null;
     const status = clientStatus ?? HttpStatus.INTERNAL_SERVER_ERROR;
     const log = `${request.method} ${request.url} - ${status} - ${err?.message ?? String(rawException)}`;
     if (clientStatus) this.logger.warn(log, 'HttpExceptionFilter');
     else this.logger.error(log, err?.stack, 'HttpExceptionFilter');
     const body: ErrorResponse = {
       statusCode: status,
       message: clientStatus ? (safeErrorText(err.message) as string) : GENERIC_ERROR_MESSAGE,
       error: null,
       data: null,
       code: clientStatus ? this.getErrorCode(status) : 'internal_server_error',
     };
     response.status(status).send(body);
     return;
   }

   const exception = rawException;
   const status = exception.getStatus();
   const exceptionResponse = exception.getResponse();

   // Extract error details
   let message = exception.message;
   let error = null;
   let code = this.getErrorCode(status);

   if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
     const responseObj = exceptionResponse as any;
     message = responseObj.message || message;
     error = responseObj.errors || responseObj.error || null;
     code = responseObj.code || code;
   }

   // A message or error that carries SQL, bound values or a stack trace is
   // logged in full and replaced for the client.
   const leaked = looksInternal(message) || looksInternal(error) ||
     (Array.isArray(message) && message.some(looksInternal));
   if (leaked) {
     this.logger.error(
       `${request.method} ${request.url} - ${status} - internal detail withheld: ${
         typeof message === 'string' ? message : JSON.stringify(message)
       }`,
       exception.stack,
       'HttpExceptionFilter',
     );
   }

   const errorResponse: ErrorResponse = {
     statusCode: status,
     message: safeErrorText(message) as string,
     error: typeof error === 'string' || Array.isArray(error) ? safeErrorText(error) : error,
     data: null,
     code,
   };

   // Log error for server errors
   if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
     this.logger.error(
       `${request.method} ${request.url} - ${status} - ${message}`,
       exception.stack,
       'HttpExceptionFilter',
     );
   } else {
     this.logger.warn(
       `${request.method} ${request.url} - ${status} - ${message}`,
       'HttpExceptionFilter',
     );
   }

   response.status(status).send(errorResponse);
 }

 private getErrorCode(status: number): string {
   switch (status) {
     case HttpStatus.BAD_REQUEST:
       return 'bad_request';
     case HttpStatus.UNAUTHORIZED:
       return 'unauthorized';
     case HttpStatus.FORBIDDEN:
       return 'forbidden';
     case HttpStatus.NOT_FOUND:
       return 'not_found';
     case HttpStatus.CONFLICT:
       return 'conflict';
     case HttpStatus.UNPROCESSABLE_ENTITY:
       return 'validation_failed';
     case HttpStatus.INTERNAL_SERVER_ERROR:
       return 'internal_server_error';
     default:
       return 'error';
   }
 }
}