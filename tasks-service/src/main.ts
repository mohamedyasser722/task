import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const config = app.get(ConfigService);

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Tasks Service')
      .setDescription(
        'Owns Task records. Calls the Users Service over HTTP to validate an ' +
          'assignment before writing, and to enrich a single task on read. ' +
          'Writes fail when that service is unreachable; reads degrade instead.',
      )
      .setVersion('1.0.0')
      .build(),
  );
  SwaggerModule.setup('docs', app, document);

  const port = config.get<string>('PORT') ?? '3002';
  await app.listen(port);
  Logger.log(
    `Tasks Service listening on ${port} (docs at /docs), ` +
      `Users Service at ${config.get('USERS_SERVICE_URL')}`,
    'Bootstrap',
  );
}

void bootstrap();
