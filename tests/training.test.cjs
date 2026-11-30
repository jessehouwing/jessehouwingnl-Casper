const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const Handlebars = require("handlebars");

const root = path.join(__dirname, "..");
const h = Handlebars.create();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

for (const name of ["training-card", "training-feed", "related-posts", "recent-posts"]) {
    h.registerPartial(name, read(`partials/${name}.hbs`));
}
h.registerPartial("post-card", '<div class="post-card">{{title}}</div>');
h.registerPartial("project-card", '<div class="project-card">{{title}}</div>');
h.registerPartial("mct-credential", read("partials/mct-credential.hbs"));
h.registerPartial("mvp-credential", read("partials/mvp-credential.hbs"));
h.registerPartial("icons/fire", "");
h.registerPartial("icons/avatar", "");
h.registerHelper("foreach", function (items, options) {
    const visible = (items || []).filter((item) => options.hash.visibility === "all" || item.visibility !== "internal");
    if (!visible.length) return options.inverse(this);
    return visible.map((item, index) => options.fn(item, {
        data: options.data,
        blockParams: Handlebars.Utils.blockParams([item, index], [null, null]),
    })).join("");
});
h.registerHelper("has", function (options) {
    const found = (this.tags || []).some((tag) => tag.name === options.hash.tag);
    return found ? options.fn(this) : options.inverse(this);
});
h.registerHelper("match", function (left, operator, right, options) {
    if (arguments.length === 3) {
        options = right;
        right = operator;
        operator = "=";
    }
    const matched = operator === "!=" ? left !== right : left === right;
    return matched ? options.fn(this) : options.inverse(this);
});
h.registerHelper("concat", (...args) => args.slice(0, -1).join(""));
h.registerHelper("post", function (options) { return options.fn(this); });
h.registerHelper("page", function (options) { return options.fn(this.page); });
h.registerHelper("is", function (context, options) {
    return context === "paged" && options.data.paged ? options.fn(this) : options.inverse(this);
});
h.registerHelper("pagination", () => "");
for (const name of ["post_class", "date", "authors", "reading_time", "t", "comments"]) {
    h.registerHelper(name, () => "");
}
h.registerHelper("img_url", (url) => url || "");

const tag = (name, slug = name.replace(/^#/, "hash-"), visibility = "internal") => ({name, slug, visibility});
const course = (overrides = {}) => ({
    title: "GH-200 GitHub Actions",
    slug: "gh-200-github-actions",
    url: "/training/gh-200-github-actions/",
    custom_template: "training",
    tags: [tag("#training"), tag("#training-github")],
    ...overrides,
});
const data = {site: {url: "https://example.test"}, custom: {show_recent_posts_footer: true}};

test("category feed renders only the current page's matching courses", () => {
    const render = h.compile('{{> "training-feed" category="#training-github"}}');
    const html = render({posts: [course(), course({title: "AZ-900", tags: [tag("#training-azure")]})]}, {data});
    assert.match(html, /GH-200 GitHub Actions/);
    assert.doesNotMatch(html, /AZ-900/);
    assert.match(html, /\/training\/gh-200-github-actions\/register\//);
    assert.match(html, /View course/);
});

test("tile-only contact courses link directly to the configured redirect", () => {
    const render = h.compile('{{> "training-card"}}');
    const html = render(course({custom_template: null, tags: [tag("#training-contact")]}), {data});
    assert.doesNotMatch(html, /View course|>Register</);
    assert.match(html, /\/training\/gh-200-github-actions\/register\/">Contact/);
});

test("Phoenix course cards use the readable badge treatment wherever they appear", () => {
    const render = h.compile('{{> "training-card"}}');
    const phoenix = render(course({tags: [tag("#training-phoenix-project")]}), {data});
    const github = render(course(), {data});
    assert.match(phoenix, /training-card--phoenix/);
    assert.doesNotMatch(github, /training-card--phoenix/);
});

test("the affected Scrum badge receives the circular edge treatment", () => {
    const render = h.compile('{{> "training-card"}}');
    const affected = render(course({slug: "psm-pspo-professional-scrum-master-and-product-owner"}), {data});
    const other = render(course(), {data});
    assert.match(affected, /training-card--round/);
    assert.doesNotMatch(other, /training-card--round/);
});

test("the introduction precedes GitHub and separate Scrum details follow the Scrum heading", () => {
    const render = h.compile(read("training.hbs"));
    h.registerHelper("get", function (resource, options) {
        if (resource === "pages") {
            assert.equal(options.hash.limit, "1");
            if (options.hash.filter === "slug:training-github-details") {
                return options.fn({pages: [{content: "GitHub participant review"}]});
            }
            assert.equal(options.hash.filter, "slug:training-scrum-schedule");
            return options.fn({pages: [{content: "Upcoming classes and participant recommendation"}]});
        }
        assert.equal(resource, "posts");
        return options.fn({posts: []});
    });
    const context = {page: {content: "Trainer introduction"}, posts: [course()]};
    const html = render(context, {data});
    assert.ok(html.indexOf("Trainer introduction") < html.indexOf('id="github"'));
    assert.ok(html.indexOf('id="github"') < html.indexOf("GitHub participant review"));
    assert.ok(html.indexOf("GitHub participant review") < html.indexOf('id="scrum"'));
    assert.ok(html.indexOf('id="scrum"') < html.indexOf("Upcoming classes and participant recommendation"));
    assert.ok(html.indexOf("Upcoming classes and participant recommendation") < html.indexOf('id="azure"'));
    const pagedHtml = render(context, {data: {...data, paged: true}});
    assert.doesNotMatch(pagedHtml, /Trainer introduction/);
    assert.doesNotMatch(pagedHtml, /GitHub participant review/);
    assert.doesNotMatch(pagedHtml, /Upcoming classes/);
});

test("GitHub details render above GitHub courses on page 1, omit on paged views, and degrade silently when absent", () => {
    const render = h.compile(read("training.hbs"));
    h.registerHelper("get", function (resource, options) {
        if (resource === "pages") {
            assert.equal(options.hash.limit, "1");
            if (options.hash.filter === "slug:training-github-details") {
                return options.fn({pages: [{content: "<blockquote>Great GitHub training!</blockquote>"}]});
            }
            return options.fn({pages: []});
        }
        return options.fn({posts: [course()]});
    });
    const html = render({page: {}}, {data});
    const github = html.match(/<section class="training-section" id="github">[^]*?<\/section>/)[0];
    assert.match(github, /training-schedule gh-content/);
    assert.ok(github.indexOf("training-credentials") < github.indexOf("Great GitHub training!"));
    assert.ok(github.indexOf("Great GitHub training!") < github.indexOf("GH-200 GitHub Actions"));

    const pagedHtml = render({page: {}}, {data: {...data, paged: true}});
    const pagedGithub = pagedHtml.match(/<section class="training-section" id="github">[^]*?<\/section>/)[0];
    assert.doesNotMatch(pagedGithub, /Great GitHub training!/);
    assert.match(pagedGithub, /GH-200 GitHub Actions/);

    for (const fail of [false, true]) {
        h.registerHelper("get", function (resource, options) {
            if (resource === "pages") {
                if (options.hash.filter === "slug:training-github-details") {
                    return fail ? options.inverse(this) : options.fn({pages: []});
                }
                return options.fn({pages: []});
            }
            return options.fn({posts: [course()]});
        });
        const absentHtml = render({page: {}}, {data});
        const absentGithub = absentHtml.match(/<section class="training-section" id="github">[^]*?<\/section>/)[0];
        assert.doesNotMatch(absentGithub, /training-schedule/);
        assert.doesNotMatch(absentGithub, /could not be loaded/);
        assert.match(absentGithub, /GH-200 GitHub Actions/);
    }
});

test("missing Scrum details degrade gracefully and query failures are reported", () => {
    const render = h.compile(read("training.hbs"));
    for (const fail of [false, true]) {
        h.registerHelper("get", function (resource, options) {
            if (resource === "pages") return fail ? options.inverse(this) : options.fn({pages: []});
            return options.fn({posts: [course()]});
        });
        const html = render({page: {content: "Trainer introduction"}}, {data});
        if (fail) assert.match(html, /Scrum training details could not be loaded/);
        else assert.doesNotMatch(html, /Scrum training details could not be loaded/);
        assert.match(html, /GH-200 GitHub Actions/);
        assert.match(html, /id="azure"/);
    }
});

test("the GitHub Star credential displays the official badge", () => {
    const render = h.compile(read("training.hbs"));
    h.registerHelper("get", function (resource, options) {
        return options.fn({posts: []});
    });
    const html = render({page: {}}, {data});
    assert.match(html, /href="https:\/\/stars\.github\.com\/profiles\/jessehouwing"[^]*?<img src="https:\/\/github\.blog\/wp-content\/uploads\/2020\/09\/github-stars-logo_Color\.png" alt=""/);
    const github = html.match(/<section class="training-section" id="github">[^]*?<\/section>/)[0];
    assert.match(github, /Microsoft MVP/);
});

test("the catalogue fetches all courses before grouping them without pagination", () => {
    const render = h.compile(read("training.hbs"));
    const posts = Array.from({length: 26}, (_, index) => course({
        title: `GitHub course ${index}`,
    }));
    posts.push(course({title: "Phoenix course", tags: [tag("#training-phoenix-project")]}));
    h.registerHelper("get", function (resource, options) {
        if (resource === "pages") return options.fn({pages: []});
        assert.equal(resource, "posts");
        assert.equal(options.hash.filter, "tag:hash-training");
        assert.equal(options.hash.limit, "100");
        assert.equal(options.hash.include, "tags");
        assert.equal(options.hash.order, "featured desc, title asc");
        return options.fn({posts});
    });
    h.registerHelper("pagination", () => "unexpected pagination");
    try {
        const html = render({page: {}, posts: []}, {data});
        assert.match(html, /GitHub course 25/);
        assert.match(html, /Phoenix course/);
        assert.doesNotMatch(html, /unexpected pagination/);
    } finally {
        h.registerHelper("pagination", () => "");
    }
});

test("category feeds preserve featured-first alphabetical query order", () => {
    const render = h.compile(read("training.hbs"));
    const posts = [
        course({title: "Featured Alpha", featured: true}),
        course({title: "Featured Scrum", featured: true, tags: [tag("#training-scrum")]}),
        course({title: "Featured Zulu", featured: true}),
        course({title: "Ordinary Alpha", featured: false}),
        course({title: "Ordinary Scrum", featured: false, tags: [tag("#training-scrum")]}),
        course({title: "Ordinary Zulu", featured: false}),
    ];
    h.registerHelper("get", function (resource, options) {
        if (resource === "pages") return options.fn({pages: []});
        assert.equal(options.hash.order, "featured desc, title asc");
        return options.fn({posts});
    });
    const html = render({page: {}}, {data});
    const github = html.match(/<section class="training-section" id="github">[^]*?<\/section>/)[0];
    const titles = [...github.matchAll(/<h3 class="post-card-title"><a[^>]*>([^<]+)<\/a>/g)].map(match => match[1]);
    assert.deepEqual(titles, ["Featured Alpha", "Featured Zulu", "Ordinary Alpha", "Ordinary Zulu"]);
    assert.doesNotMatch(github, /Featured Scrum|Ordinary Scrum/);
});

test("blog recommendations precede matching projects and courses; internal tags only", () => {
    const render = h.compile(read("post.hbs"));
    const article = {
        id: "article-id",
        title: "Article",
        tags: [
            tag("#project-tool"),
            tag("#training-gh-200-github-actions"),
            tag("training-other", "hash-training-other", "public"),
        ],
        primary_tag: {slug: "github"},
    };
    h.registerHelper("get", function (resource, options) {
        let results;
        if (options.hash.filter === "tag:hash-project") {
            results = [{slug: "tool", title: "Project"}];
        } else if (options.hash.filter === "tag:hash-training") {
            results = [course(), course({slug: "other", title: "Unrelated"})];
        } else {
            assert.match(options.hash.filter, /tag:-hash-project\+tag:-hash-training/);
            results = [{title: "Related article"}];
        }
        return options.fn({posts: results}, {
            data: options.data,
            blockParams: Handlebars.Utils.blockParams([results], [null]),
        });
    });
    const html = render(article, {data});
    assert.ok(html.indexOf("Related posts") < html.indexOf("Related projects"));
    assert.ok(html.indexOf("Related projects") < html.indexOf("Related training"));
    assert.match(html, /Related article/);
    assert.match(html, /GH-200 GitHub Actions/);
    assert.doesNotMatch(html, /Unrelated/);
});

test("recent-post fallback retains the current article id", () => {
    const render = h.compile(read("post.hbs"));
    let sawFallback = false;
    h.registerHelper("get", function (resource, options) {
        let results = [];
        if (options.hash.filter.startsWith("id:-{{article_id}}")) {
            assert.equal(this.article_id, "article-id");
            sawFallback = true;
            results = [{title: "Recent article"}];
        }
        return options.fn({posts: results}, {
            data: options.data,
            blockParams: Handlebars.Utils.blockParams([results], [null]),
        });
    });
    const html = render({id: "article-id", title: "Article", tags: [], primary_tag: {slug: "github"}}, {data});
    assert.ok(sawFallback);
    assert.match(html, /Recent posts/);
    assert.match(html, /Recent article/);
});

test("course detail related articles exclude course and project entries", () => {
    const render = h.compile(read("custom-training.hbs"));
    h.registerHelper("get", function (resource, options) {
        assert.equal(options.hash.filter, "tag:hash-training-{{slug}}+tag:-hash-training+tag:-hash-project");
        const results = [{title: "A related article"}];
        return options.fn({posts: results}, {
            data: options.data,
            blockParams: Handlebars.Utils.blockParams([results], [null]),
        });
    });
    const html = render(course({
        feature_image: "https://example.test/course-badge.png",
        feature_image_alt: "GitHub Actions certification badge",
    }), {data});
    assert.match(html, /A related article/);
    assert.match(html, /<h1 class="article-title">GH-200 GitHub Actions<\/h1>/);
    assert.match(html, /class="training-course-badge"/);
    assert.match(html, /src="https:\/\/example\.test\/course-badge\.png"/);
    assert.match(html, /alt="GitHub Actions certification badge"/);
    assert.doesNotMatch(html, /class="article-image"/);
});

test("course details render without a feature-image badge", () => {
    const render = h.compile(read("custom-training.hbs"));
    h.registerHelper("get", function (resource, options) {
        const results = [{title: "A related article"}];
        return options.fn({posts: results}, {
            data: options.data,
            blockParams: Handlebars.Utils.blockParams([results], [null]),
        });
    });
    const html = render(course({feature_image: null}), {data});
    assert.match(html, /<h1 class="article-title">GH-200 GitHub Actions<\/h1>/);
    assert.doesNotMatch(html, /training-course-badge|class="article-image"/);
});

test("Phoenix course details give transparent badges a readable backing", () => {
    const render = h.compile(read("custom-training.hbs"));
    h.registerHelper("get", function (resource, options) {
        const posts = [];
        return options.fn({posts}, {
            data: options.data,
            blockParams: Handlebars.Utils.blockParams([posts], [null]),
        });
    });
    const html = render(course({
        feature_image: "https://example.test/phoenix.png",
        tags: [tag("#training-phoenix-project")],
    }), {data});
    assert.match(html, /training-course-badge--phoenix/);
});
