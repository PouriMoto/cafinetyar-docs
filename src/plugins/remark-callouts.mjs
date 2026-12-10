// تبدیل :::info[عنوان] ... ::: به <aside class="callout callout-info">
// و ::::card به <section class="card-block">.  هر دایرکتیو ناشناخته به متن اصلی برمی‌گردد.
import { visit } from 'unist-util-visit';

const TITLES = {
  info: 'اطلاعات', note: 'یادداشت', tip: 'نکته', warning: 'هشدار', danger: 'خطا / توقف',
  success: 'موفقیت', summary: 'خلاصه', result: 'نتیجه',
};

export default function remarkCallouts() {
  return (tree, file) => {
    visit(tree, (node, index, parent) => {
      // بلوک ```mermaid → نمودار (در مرورگر رسم می‌شود)
      if (node.type === 'code' && node.lang === 'mermaid') {
        const esc = node.value.replace(/&/g, '&amp;').replace(/</g, '&lt;');
        parent.children[index] = { type: 'html', value: `<pre class="mermaid">${esc}</pre>` };
        return;
      }
      if (node.type === 'textDirective' || node.type === 'leafDirective') {
        // مثلاً «ساعت 10:30» یا «id:abc» نباید دایرکتیو شود
        const { start, end } = node.position;
        parent.children[index] = { type: 'text', value: String(file.value).slice(start.offset, end.offset) };
        return;
      }
      if (node.type !== 'containerDirective') return;
      const data = node.data || (node.data = {});
      if (node.name === 'step') {
        // مرحله تصویری: عنوان داخل [] ، متن و تصویر داخل بدنه
        data.hName = 'section';
        data.hProperties = { className: ['step'] };
        const first = node.children[0];
        if (first?.data?.directiveLabel) {
          first.data.hName = 'h3';
          first.data.hProperties = { className: ['step-title'] };
        }
        return;
      }
      if (node.name === 'card') {
        data.hName = 'section';
        data.hProperties = { className: ['card-block'] };
        return;
      }
      if (!TITLES[node.name]) {
        // ناشناخته: بی‌اثر
        data.hName = 'div';
        return;
      }
      data.hName = 'aside';
      data.hProperties = { className: ['callout', `callout-${node.name}`], role: 'note' };
      const first = node.children[0];
      if (first?.data?.directiveLabel) {
        first.data.hName = 'p';
        first.data.hProperties = { className: ['callout-title'] };
      } else {
        node.children.unshift({
          type: 'paragraph',
          data: { hName: 'p', hProperties: { className: ['callout-title'] } },
          children: [{ type: 'text', value: TITLES[node.name] }],
        });
      }
    });
  };
}
