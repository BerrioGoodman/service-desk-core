import { describeRequestRepositoryContract } from '../../../testing/request-repository.contract.js';
import { InMemoryRequestRepository } from './in-memory-request-repository.js';

describeRequestRepositoryContract('memoria', async () => new InMemoryRequestRepository());
