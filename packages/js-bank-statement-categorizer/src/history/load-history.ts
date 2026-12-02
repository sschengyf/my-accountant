import { FileState, historyPath, readJsonFile } from '../files';
import { History, parseHistory } from './history';

export const loadHistory = (dataDir: string): FileState<History> =>
  readJsonFile(historyPath(dataDir), parseHistory);
