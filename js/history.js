// 復原 / 重做 歷史堆疊（快照式；染色陣列為不可變，快照間共用參照以節省記憶體）
export class History {
  constructor(limit = 80) {
    this.limit = limit;
    this.stack = [];
    this.index = -1;
  }
  push(snap) {
    this.stack.splice(this.index + 1);
    this.stack.push(snap);
    if (this.stack.length > this.limit) this.stack.shift();
    this.index = this.stack.length - 1;
  }
  canUndo() { return this.index > 0; }
  canRedo() { return this.index < this.stack.length - 1; }
  undo() { if (!this.canUndo()) return null; const cur = this.stack[this.index]; this.index--; return { snap: this.stack[this.index], label: cur.label }; }
  redo() { if (!this.canRedo()) return null; this.index++; const s = this.stack[this.index]; return { snap: s, label: s.label }; }
  reset(snap) { this.stack = [snap]; this.index = 0; }
}
