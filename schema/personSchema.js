export const PERSON_PROFILE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "title",
    "name",
    "profession",
    "image",
    "social_links",
    "birthday",
    "birth_sign",
    "birthplace",
    "age",
    "fans_also_viewed",
    "is_a_member_of",
    "content",
    "sources",
  ],
  properties: {
    title: { type: "string" },
    name: { type: "string" },
    profession: { type: "string" },
    image: { type: "string" },

    social_links: {
      type: "array",
      items: { type: "string" },
    },

    birthday: { type: "string" },
    birth_sign: { type: "string" },
    birthplace: { type: "string" },
    age: { type: "string" },

    fans_also_viewed: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "profession", "link", "image", "social_links"],
        properties: {
          name: { type: "string" },
          profession: { type: "string" },
          link: { type: "string" },
          image: { type: "string" },
          social_links: {
            type: "array",
            items: { type: "string" },
          },
        },
      },
    },

    is_a_member_of: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "image", "link"],
        properties: {
          title: { type: "string" },
          image: { type: "string" },
          link: { type: "string" },
        },
      },
    },

    content: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["header", "content"],
        properties: {
          header: { type: "string" },
          content: { type: "string" },
        },
      },
    },

    sources: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["url", "title"],
        properties: {
          url: { type: "string" },
          title: { type: "string" },
        },
      },
    },
  },
};

