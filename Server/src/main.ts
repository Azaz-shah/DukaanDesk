import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { validationExceptionFactory } from './common/validation/validation.factory';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api/v1');

  const corsOrigins = (process.env.CORS_ORIGIN ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({ origin: corsOrigins, credentials: true });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      exceptionFactory: validationExceptionFactory,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new ResponseInterceptor());

  // bigint columns (money) are serialised as strings so no precision is lost.
  app
    .getHttpAdapter()
    .getInstance()
    .set('json replacer', (_key: string, value: unknown) =>
      typeof value === 'bigint' ? value.toString() : value,
    );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('DukaanDesk Store POS API')
    .setDescription(
      'Multi-tenant Store POS SaaS API. Endpoints 1-30: health, authentication, stores, settings, users, devices, license and subscription billing.',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document, {
    // Swagger UI 5 switches to a dark theme (and adds the `dark-mode` class to
    // <html>) when the OS prefers dark colours. The docs are kept on the light
    // layout: the dark-mode media query is reported as light so the theme is
    // never activated, and the toggle that would switch it back is hidden.
    customCss: '.dark-mode-toggle { display: none !important; }',
    customJsStr: `
      (function () {
        var nativeMatchMedia = window.matchMedia.bind(window);
        window.matchMedia = function (query) {
          if (typeof query === 'string' && query.indexOf('prefers-color-scheme') !== -1) {
            return nativeMatchMedia('(prefers-color-scheme: light)');
          }
          return nativeMatchMedia(query);
        };
      })();
    `,
  });

  const port = Number(process.env.PORT ?? 5000);
  await app.listen(port);

  Logger.log(`API listening on http://localhost:${port}/api/v1`, 'Bootstrap');
  Logger.log(`Swagger docs on http://localhost:${port}/api/docs`, 'Bootstrap');
}

void bootstrap();
