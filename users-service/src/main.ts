import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.useGlobalPipes(
    new ValidationPipe({
      // Strip properties with no decorator, then reject any request that carried
      // them. Silently ignoring unknown fields hides client typos.
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const config = app.get(ConfigService);

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Users Service')
      .setDescription(
        'Owns User records. The Tasks Service calls GET /users/:id on this ' +
          'service to validate and enrich task assignments, and this service ' +
          'calls the Tasks Service to answer GET /users/:id/tasks - which ' +
          'fails with 503 rather than reporting an empty list when that ' +
          'service cannot be reached.',
      )
      .setVersion('1.0.0')
      .build(),
  );
  SwaggerModule.setup('docs', app, document);

  const port = config.get<string>('PORT') ?? '3001';
  await app.listen(port);
  Logger.log(
    `Users Service listening on ${port} (docs at /docs), ` +
      `Tasks Service at ${config.get('TASKS_SERVICE_URL')}`,
    'Bootstrap',
  );
}

void bootstrap();
