import { jest } from '@jest/globals';

// Creating and migrating a fresh database in beforeAll takes a few seconds, more on a cold CI runner.
jest.setTimeout(60_000);
