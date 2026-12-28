import { randomUUID } from 'node:crypto';
import { boundsOf, unionOf, zOnTop, } from '@undone/canvas/core';
function makeStroke(color = '#38bdf8') {
    return { color, width: 2, style: 'solid', sketch: 1 };
}
function makeConnector(id, z, from, to, label = '', color = '#94a3b8') {
    const sx = from.x + from.w / 2;
    const sy = from.y + from.h / 2;
    const ex = to.x + to.w / 2;
    const ey = to.y + to.h / 2;
    const minX = Math.min(sx, ex);
    const minY = Math.min(sy, ey);
    return {
        id,
        type: 'connector',
        x: minX,
        y: minY,
        w: Math.max(1, Math.abs(ex - sx)),
        h: Math.max(1, Math.abs(ey - sy)),
        rotation: 0,
        z,
        parentId: null,
        locked: false,
        opacity: 1,
        meta: {},
        points: [
            [sx - minX, sy - minY],
            [ex - minX, ey - minY],
        ],
        start: { bind: from.id, head: 'none' },
        end: { bind: to.id, head: 'arrow' },
        stroke: makeStroke(color),
        label,
    };
}
export function compileSpatialLayout(doc, spec) {
    const existingBoxes = Object.values(doc.objects).map(boundsOf);
    const existingUnion = unionOf(existingBoxes);
    const originX = existingUnion ? Math.round(existingUnion.x + existingUnion.w + 96) : 80;
    const originY = existingUnion ? Math.round(existingUnion.y) : 80;
    let nextZ = zOnTop(doc);
    const ops = [];
    const createdIds = [];
    if (spec.layout === 'auto_tidy_grid') {
        const cols = Math.max(1, spec.columns ?? 3);
        const gap = Math.max(16, spec.gap ?? 32);
        const items = Object.values(doc.objects)
            .filter((o) => o.type !== 'connector' && !o.parentId)
            .sort((a, b) => a.y - b.y || a.x - b.x);
        let cursorX = 80;
        let cursorY = 80;
        let rowHeight = 0;
        items.forEach((obj, idx) => {
            if (idx > 0 && idx % cols === 0) {
                cursorX = 80;
                cursorY += rowHeight + gap;
                rowHeight = 0;
            }
            ops.push({ op: 'patch', id: obj.id, set: { x: cursorX, y: cursorY } });
            cursorX += obj.w + gap;
            rowHeight = Math.max(rowHeight, obj.h);
        });
        return { ops, createdIds };
    }
    if (spec.layout === 'mindmap') {
        const centerId = randomUUID();
        const center = {
            id: centerId,
            type: 'shape',
            kind: 'ellipse',
            x: originX + 260,
            y: originY + Math.max(120, spec.branches.length * 70),
            w: 220,
            h: 96,
            rotation: 0,
            z: nextZ++,
            parentId: null,
            locked: false,
            opacity: 1,
            meta: {},
            stroke: makeStroke('#c084fc'),
            fill: 'rgba(15, 23, 42, 0.92)',
            label: spec.centerTitle,
        };
        ops.push({ op: 'put', object: center });
        createdIds.push(centerId);
        spec.branches.forEach((branch, i) => {
            const bId = randomUUID();
            const bY = originY + i * 160;
            const bX = originX + 580;
            const color = branch.color ?? '#38bdf8';
            const bObj = {
                id: bId,
                type: 'shape',
                kind: 'rect',
                x: bX,
                y: bY,
                w: 210,
                h: 70,
                rotation: 0,
                z: nextZ++,
                parentId: null,
                locked: false,
                opacity: 1,
                meta: {},
                stroke: makeStroke(color),
                fill: 'rgba(15, 23, 42, 0.88)',
                label: branch.title,
            };
            ops.push({ op: 'put', object: bObj });
            createdIds.push(bId);
            const connId = randomUUID();
            ops.push({ op: 'put', object: makeConnector(connId, nextZ++, center, bObj, '', color) });
            createdIds.push(connId);
            (branch.children ?? []).forEach((child, ci) => {
                const cId = randomUUID();
                const cObj = {
                    id: cId,
                    type: 'shape',
                    kind: 'rect',
                    x: bX + 270,
                    y: bY + ci * 56,
                    w: 190,
                    h: 44,
                    rotation: 0,
                    z: nextZ++,
                    parentId: null,
                    locked: false,
                    opacity: 1,
                    meta: {},
                    stroke: makeStroke('#94a3b8'),
                    fill: 'rgba(30, 41, 59, 0.85)',
                    label: child,
                };
                ops.push({ op: 'put', object: cObj });
                createdIds.push(cId);
                const childConn = randomUUID();
                ops.push({ op: 'put', object: makeConnector(childConn, nextZ++, bObj, cObj, '', '#64748b') });
                createdIds.push(childConn);
            });
        });
        return { ops, createdIds };
    }
    if (spec.layout === 'flowchart') {
        const cols = Math.max(1, Math.ceil(Math.sqrt(spec.nodes.length)));
        const nodeMap = new Map();
        spec.nodes.forEach((n, i) => {
            const id = randomUUID();
            const obj = {
                id,
                type: 'shape',
                kind: n.kind ?? 'rect',
                x: originX + (i % cols) * 280,
                y: originY + Math.floor(i / cols) * 150,
                w: 200,
                h: 76,
                rotation: 0,
                z: nextZ++,
                parentId: null,
                locked: false,
                opacity: 1,
                meta: { flowKey: n.key },
                stroke: makeStroke(n.color ?? '#38bdf8'),
                fill: 'rgba(15, 23, 42, 0.9)',
                label: n.label,
            };
            nodeMap.set(n.key, obj);
            ops.push({ op: 'put', object: obj });
            createdIds.push(id);
        });
        for (const edge of spec.edges) {
            const from = nodeMap.get(edge.from);
            const to = nodeMap.get(edge.to);
            if (!from || !to)
                continue;
            const cid = randomUUID();
            ops.push({ op: 'put', object: makeConnector(cid, nextZ++, from, to, edge.label ?? '') });
            createdIds.push(cid);
        }
        return { ops, createdIds };
    }
    if (spec.layout === 'flashcard_deck') {
        const cols = 2;
        spec.cards.forEach((card, i) => {
            const id = randomUUID();
            const obj = {
                id,
                type: 'block',
                blockType: 'undone:flashcard',
                x: originX + (i % cols) * 344,
                y: originY + Math.floor(i / cols) * 214,
                w: 320,
                h: 190,
                rotation: 0,
                z: nextZ++,
                parentId: null,
                locked: false,
                opacity: 1,
                meta: {},
                props: {
                    front: card.front,
                    back: card.back,
                    mastery: card.mastery ?? 'new',
                    flipped: false,
                },
            };
            ops.push({ op: 'put', object: obj });
            createdIds.push(id);
        });
        return { ops, createdIds };
    }
    // study_board
    const mdId = randomUUID();
    ops.push({
        op: 'put',
        object: {
            id: mdId,
            type: 'block',
            blockType: 'undone:markdown',
            x: originX,
            y: originY,
            w: 400,
            h: 280,
            rotation: 0,
            z: nextZ++,
            parentId: null,
            locked: false,
            opacity: 1,
            meta: {},
            props: { title: spec.title, markdown: spec.markdown },
        },
    });
    createdIds.push(mdId);
    spec.tasks.forEach((taskGroup, i) => {
        const kbId = randomUUID();
        ops.push({
            op: 'put',
            object: {
                id: kbId,
                type: 'block',
                blockType: 'undone:mini-kanban',
                x: originX + 430,
                y: originY + i * 280,
                w: 380,
                h: 250,
                rotation: 0,
                z: nextZ++,
                parentId: null,
                locked: false,
                opacity: 1,
                meta: {},
                props: {
                    title: taskGroup.title,
                    columns: [
                        {
                            id: 'todo',
                            title: 'To Do',
                            items: taskGroup.items.map((text, idx) => ({ id: `${kbId}_${idx}`, text, done: false })),
                        },
                        { id: 'done', title: 'Done', items: [] },
                    ],
                },
            },
        });
        createdIds.push(kbId);
    });
    return { ops, createdIds };
}
