const whatsappLink = (number = '') => {
    const value = String(number).trim();
    return /^[1-9][0-9]{7,14}$/.test(value) ? `https://wa.me/${value}` : '';
};

module.exports = { whatsappLink };
