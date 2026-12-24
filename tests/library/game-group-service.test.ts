import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Game } from '../../src/domain/model/game';
import { GameGroupService } from '../../src/main/services/library/game-group-service';

test('game group commands return the current library projection after mutation', () => {
  let game: Game<number> | null = null;
  let count = 0;
  const service = new GameGroupService(
    {
      createGame(title, ids) {
        count = ids.length;
        game = new Game(1, title);
        return game;
      },
      renameGame(id, title) {
        game = new Game(id, title);
        return game;
      }
    },
    {
      findGame(id) {
        return game?.id === id ? { id, title: game.title, romCount: count } : null;
      }
    }
  );
  assert.deepEqual(service.create(' First ', ['a', 'b']), { id: 1, title: 'First', romCount: 2 });
  assert.deepEqual(service.rename(1, 'Second'), { id: 1, title: 'Second', romCount: 2 });
});
