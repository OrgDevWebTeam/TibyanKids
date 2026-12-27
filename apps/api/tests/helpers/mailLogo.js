/** An email's HTML without the logo, which is inside the email: nothing else may be a picture. */
export const besidesLogo = (html) => html.replace(/<img src="cid:tibyan-kids-logo"[^>]*>/, "");
