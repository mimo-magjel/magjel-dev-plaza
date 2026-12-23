/* Innovation Board — tiny dependency-free client for site/data.json */
(() => {
  'use strict';

  const state = {
    query: '',
    tag: '全部',
    sort: 'newest',
    data: null,
  };

  const $ = (id) => document.getElementById(id);

  const els = {
    search: $('search'),
    sort: $('sort'),
    filters: $('tag-filters'),
    projects: $('projects'),
    count: $('result-count'),
    loading: $('state-loading'),
    error: $('state-error'),
    empty: $('state-empty'),
  };

  const byString = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'dataset') Object.assign(node.dataset, value);
      else if (value === true) node.setAttribute(key, '');
      else node.setAttribute(key, String(value));
    }
    append(node, children);
    return node;
  }

  function append(node, children) {
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || child === false) continue;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
  }

  function setText(id, text) {
    const node = $(id);
    if (node) node.textContent = text;
  }

  function initials(name) {
    const text = String(name || '').trim();
    if (!text) return '↗';
    const words = text.split(/\s+/);
    if (words.length >= 2) {
      return (Array.from(words[0])[0] + Array.from(words[1])[0]).toUpperCase();
    }
    return Array.from(text).slice(0, 2).join('');
  }

  function hydrate(data) {
    const { site, projects } = data;

    setText('site-name', site.name);
    setText('site-tagline', site.tagline);
    setText('site-description', site.description);
    setText('footer-name', site.name);

    document.title = `${site.name} · ${site.tagline}`;
    const metaDescription = document.querySelector('meta[name="description"]');
    if (metaDescription) metaDescription.setAttribute('content', site.description);

    for (const link of document.querySelectorAll('[data-link]')) {
      const href = site.links && site.links[link.dataset.link];
      if (!href) continue;
      link.setAttribute('href', href);
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
    }

    const authors = new Set(projects.map((project) => String(project.author).toLowerCase()));
    const tags = new Set(projects.flatMap((project) => project.tags));
    setText('stat-projects', String(projects.length));
    setText('stat-authors', String(authors.size));
    setText('stat-tags', String(tags.size));
  }

  function buildFilters() {
    const { data } = state;
    const counts = new Map();
    for (const project of data.projects) {
      for (const tag of project.tags) counts.set(tag, (counts.get(tag) || 0) + 1);
    }

    const allTags = [];
    for (const tag of ['全部', ...data.tags, ...counts.keys()]) {
      if (!allTags.includes(tag)) allTags.push(tag);
    }

    els.filters.replaceChildren(
      ...allTags.map((tag) => {
        const button = el(
          'button',
          {
            type: 'button',
            class: 'filter',
            'data-tag': tag,
            'aria-pressed': tag === state.tag ? 'true' : 'false',
          },
          tag,
          el(
            'span',
            { class: 'filter-count' },
            String(tag === '全部' ? data.projects.length : counts.get(tag) || 0),
          ),
        );
        button.addEventListener('click', () => {
          state.tag = tag;
          syncFilterButtons();
          render();
        });
        return button;
      }),
    );
  }

  function syncFilterButtons() {
    for (const button of els.filters.querySelectorAll('.filter')) {
      button.setAttribute('aria-pressed', button.dataset.tag === state.tag ? 'true' : 'false');
    }
  }

  function visibleProjects() {
    const { data, query, tag, sort } = state;
    const needle = query.trim().toLowerCase();
    let list = data.projects.slice();

    if (tag !== '全部') list = list.filter((project) => project.tags.includes(tag));

    if (needle) {
      list = list.filter((project) => {
        const haystack = [
          project.name,
          project.tagline,
          project.description,
          project.author,
          project.license,
          ...project.tags,
        ]
          .join('\n')
          .toLowerCase();
        return haystack.includes(needle);
      });
    }

    if (sort === 'newest') {
      list.sort((a, b) => byString(b.addedAt, a.addedAt) || a.name.localeCompare(b.name, 'zh-Hans-CN'));
    } else if (sort === 'oldest') {
      list.sort((a, b) => byString(a.addedAt, b.addedAt) || a.name.localeCompare(b.name, 'zh-Hans-CN'));
    } else if (sort === 'name') {
      list.sort((a, b) =>
        a.name.localeCompare(b.name, 'zh-Hans-CN', { numeric: true, sensitivity: 'base' }),
      );
    }

    return list;
  }

  function card(project, index) {
    const titleId = `project-title-${index}`;

    const cover = el('a', {
      class: 'card-cover',
      href: project.repoUrl,
      target: '_blank',
      rel: 'noopener noreferrer',
      tabindex: '-1',
      'aria-hidden': 'true',
    });
    cover.append(el('span', { class: 'cover-fallback' }, initials(project.name)));
    const image = el('img', {
      src: project.ogImage,
      alt: '',
      loading: 'lazy',
      decoding: 'async',
      referrerpolicy: 'no-referrer',
    });
    image.addEventListener('error', () => {
      cover.classList.add('is-broken');
      image.remove();
    });
    cover.append(image);

    const tagRow = el(
      'div',
      { class: 'card-tags' },
      ...project.tags.map((tag) => el('span', { class: 'tag' }, tag)),
    );

    const title = el(
      'h3',
      { class: 'card-title', id: titleId },
      el(
        'a',
        { href: project.repoUrl, target: '_blank', rel: 'noopener noreferrer' },
        project.name,
      ),
    );

    const author = el(
      'span',
      { class: 'card-author' },
      el('span', { class: 'author-dot', 'aria-hidden': 'true' }, initials(project.author).slice(0, 1)),
      el(
        'a',
        { href: project.authorUrl, target: '_blank', rel: 'noopener noreferrer' },
        `@${project.author}`,
      ),
    );

    const facts = el('span', { class: 'card-facts' });
    if (project.homepage) {
      facts.append(
        el(
          'a',
          { href: project.homepage, target: '_blank', rel: 'noopener noreferrer' },
          '主页',
        ),
        ' · ',
      );
    }
    facts.append(
      el('span', { class: 'license-chip' }, project.license),
      ' · ',
      el('span', { title: `收录于 ${project.addedAt}` }, `收录 ${project.addedAt}`),
    );

    const meta = el('div', { class: 'card-meta' }, author, facts);
    const open = el(
      'a',
      { class: 'card-open', href: project.repoUrl, target: '_blank', rel: 'noopener noreferrer' },
      '查看原仓库 ',
      el('span', { class: 'arrow', 'aria-hidden': 'true' }, '↗'),
    );

    const body = el('div', { class: 'card-body' }, tagRow, title, el('p', { class: 'card-tagline' }, project.tagline));
    if (project.description) {
      body.append(el('p', { class: 'card-desc' }, project.description));
    }
    body.append(meta, open);

    return el('article', { class: 'card', 'aria-labelledby': titleId }, cover, body);
  }

  function renderEmpty(noProjects) {
    els.empty.replaceChildren();

    if (noProjects) {
      els.empty.append(
        el('p', { class: 'empty-title' }, '公告板还没有收录项目'),
        el(
          'p',
          { class: 'empty-copy' },
          '第一个位置留给你。把作品贴出来，把权利留给自己。',
        ),
      );
      const submit = state.data.site.links.submit;
      if (submit) {
        els.empty.append(
          el(
            'a',
            { class: 'empty-action', href: submit, target: '_blank', rel: 'noopener noreferrer' },
            '提交第一个项目 ↗',
          ),
        );
      }
    } else {
      els.empty.append(
        el('p', { class: 'empty-title' }, '没有找到匹配的项目'),
        el('p', { class: 'empty-copy' }, '换个关键词，或清除筛选，看看公告板上的全部项目。'),
      );
      const clear = el('button', { class: 'empty-action', type: 'button' }, '清除筛选');
      clear.addEventListener('click', () => {
        state.query = '';
        state.tag = '全部';
        els.search.value = '';
        syncFilterButtons();
        render();
      });
      els.empty.append(clear);
    }
  }

  function render() {
    const list = visibleProjects();
    const total = state.data.projects.length;

    els.projects.replaceChildren(...list.map(card));

    const filtered = state.query.trim() !== '' || state.tag !== '全部';
    els.count.textContent = filtered
      ? `显示 ${list.length} / ${total} 个项目`
      : `共 ${total} 个项目 · 全部权利归作者`;

    els.empty.hidden = list.length > 0;
    if (list.length === 0) renderEmpty(total === 0);
  }

  async function load() {
    try {
      const response = await fetch('data.json', { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!data || !data.site || !Array.isArray(data.projects)) {
        throw new Error('data.json 格式不正确');
      }

      state.data = data;
      hydrate(data);
      buildFilters();
      render();
      els.loading.hidden = true;
    } catch (error) {
      console.error('Failed to load board data', error);
      els.loading.hidden = true;
      els.error.hidden = false;
    }
  }

  els.search.addEventListener('input', () => {
    state.query = els.search.value;
    render();
  });

  els.sort.addEventListener('change', () => {
    state.sort = els.sort.value;
    render();
  });

  load();
})();
